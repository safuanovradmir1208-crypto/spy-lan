"""«Крокодил», «Викторина» и «Буквы».

Запуск из папки spy-lan:
    python3 -m unittest discover -s tests -v
"""

import json
import queue
import unittest

from test_server import s


class MoreGamesTests(unittest.TestCase):
    def setUp(self):
        with s.ROOMS_LOCK:
            for room in s.ROOMS.values():
                s.cancel_room_timer_locked(room)
            s.ROOMS.clear()

    def tearDown(self):
        with s.ROOMS_LOCK:
            for room in s.ROOMS.values():
                s.cancel_room_timer_locked(room)
            s.ROOMS.clear()

    def room(self, count=3, game=None):
        res = s.handle_action({"action": "create", "name": "Игрок 0"})
        room, pids = s.ROOMS[res["room"]], [res["player"]]
        for i in range(1, count):
            pids.append(s.handle_action({"action": "join", "room": room.code, "name": f"Игрок {i}"})["player"])
        for pid in pids:
            room.clients[pid] = [queue.Queue()]
        if game:
            self.ok(room, pids[0], "set_game", game=game)
        return room, pids

    def act(self, room, pid, action, **data):
        return s.handle_action({"action": action, "room": room.code, "player": pid, **data})

    def ok(self, room, pid, action, **data):
        res = self.act(room, pid, action, **data)
        self.assertTrue(res["ok"], res)
        return res

    def fails(self, room, pid, action, **data):
        res = self.act(room, pid, action, **data)
        self.assertFalse(res["ok"], res)
        self.assertNotIn("Что-то пошло не так", res["error"])
        return res

    # ---------- контент ----------

    def test_new_content(self):
        self.assertTrue({"crocodile", "quiz", "letters"} <= set(s.GAMES))
        ids = [p["id"] for p in s.EXPLAIN_PACKS]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertGreaterEqual(len(s.EXPLAIN_PACKS), 4)
        words = []
        for pack in s.EXPLAIN_PACKS:
            self.assertGreaterEqual(len(pack["words"]), 15, pack["id"])
            self.assertTrue(pack["title"] and pack["description"])
            for word in pack["words"]:
                self.assertEqual(word, word.strip())
                self.assertTrue(1 < len(word) <= 40)
            words.extend(pack["words"])
        self.assertEqual(len(words), len(set(words)), "Слова «Крокодила» не должны повторяться")

        self.assertGreaterEqual(len(s.QUIZ_QUESTIONS), 30)
        questions = [q["q"] for q in s.QUIZ_QUESTIONS]
        self.assertEqual(len(questions), len(set(questions)))
        for q in s.QUIZ_QUESTIONS:
            self.assertEqual(len(q["options"]), 4, q["q"])
            self.assertEqual(len(set(q["options"])), 4, q["q"])
            self.assertIn(q["correct"], range(4))

        self.assertGreaterEqual(len(s.LETTERS_WORDS), 50)
        self.assertEqual(len(s.LETTERS_WORDS), len(set(s.LETTERS_WORDS)))
        for word in s.LETTERS_WORDS:
            self.assertEqual(word, word.strip().lower())
            self.assertTrue(word.isalpha())
            self.assertTrue(5 <= len(word) <= 12, word)

    def test_pack_selection_by_game(self):
        room, pids = self.room()
        self.fails(room, pids[0], "set_packs", packs=["home"])
        self.ok(room, pids[0], "set_game", game="crocodile")
        self.ok(room, pids[0], "set_packs", packs=["home", "nature"])
        self.assertEqual(room.crocodile_packs, ["home", "nature"])
        self.ok(room, pids[0], "set_game", game="quiz")
        self.fails(room, pids[0], "set_packs", packs=["home"])
        self.ok(room, pids[0], "set_game", game="letters")
        self.fails(room, pids[0], "set_packs", packs=["home"])

    # ---------- «Крокодил» ----------

    def start_crocodile(self, count=4):
        room, pids = self.room(count, "crocodile")
        self.ok(room, pids[0], "set_packs", packs=["internet"])
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "crocodile")
        return room, pids

    def test_crocodile_word_and_guess(self):
        room, pids = self.start_crocodile()
        c = room.crocodile
        explainer, word = c["explainer_id"], c["word"]
        self.assertIn(explainer, pids)
        self.assertIn(word, s.EXPLAIN_PACKS_BY_ID["internet"]["words"])
        for pid in pids:
            view = s.build_view(room, pid)
            data = view["crocodile"]
            self.assertEqual(data["explainerId"], explainer)
            if pid == explainer:
                self.assertTrue(data["youExplain"])
                self.assertEqual(data["word"], word)
            else:
                self.assertFalse(data["youExplain"])
                self.assertNotIn("word", data)
                self.assertNotIn(word.lower(), json.dumps(data, ensure_ascii=False).lower())
        self.assertIn("chat", s.build_view(room, explainer))

        # объясняющий не может назвать слово — сообщение не отправляется
        res = self.fails(room, explainer, "chat_send", text=f"Это же {word.upper()}!")
        self.assertIn("нельзя", res["error"].lower())
        self.assertEqual(room.chat, [])
        # обычная подсказка проходит
        self.ok(room, explainer, "chat_send", text="Это что-то из интернета")
        self.assertEqual(len(room.chat), 1)

        guesser = next(pid for pid in pids if pid != explainer)
        self.ok(room, guesser, "chat_send", text=f"Ого, это {word.lower()}!!")
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "crocodile_guessed")
        self.assertEqual(c["guesser_id"], guesser)
        deltas = s.build_view(room, pids[0])["result"]["deltas"]
        self.assertEqual(deltas[guesser], s.CROCODILE_GUESS_POINTS)
        self.assertEqual(deltas[explainer], s.CROCODILE_EXPLAINER_POINTS)
        for pid in pids:
            if pid not in (guesser, explainer):
                self.assertEqual(deltas[pid], 0)
        res_view = s.build_view(room, pids[0])["result"]
        self.assertEqual(res_view["word"], word)
        self.assertEqual(res_view["explainerId"], explainer)
        self.assertEqual(res_view["guesserId"], guesser)
        # чат в результате доступен
        self.ok(room, pids[0], "chat_send", text="gg")

        # новый раунд — другой объясняющий и другое слово
        old_explainer, old_word = explainer, word
        self.ok(room, pids[0], "next_round")
        self.assertEqual((room.phase, room.round), ("crocodile", 2))
        self.assertNotEqual(room.crocodile["explainer_id"], old_explainer)
        self.assertNotEqual(room.crocodile["word"], old_word)
        self.assertEqual(room.chat, [])

    def test_crocodile_timeout_skip_and_isolation(self):
        room, pids = self.start_crocodile()
        s.on_crocodile_timeout(room)
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "crocodile_timeout")
        self.assertTrue(all(p["score"] == 0 for p in room.players.values()))
        self.assertEqual(s.build_view(room, pids[0])["result"]["guesserId"], None)

        self.ok(room, pids[0], "next_round")
        self.fails(room, pids[1], "crocodile_skip")
        self.ok(room, pids[0], "crocodile_skip")
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "crocodile_skip")
        self.assertFalse(self.act(room, pids[0], "crocodile_skip")["ok"])

        self.ok(room, pids[0], "to_lobby")
        self.assertIsNone(room.crocodile)
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "crocodile")

    # ---------- «Викторина» ----------

    def start_quiz(self):
        room, pids = self.room(3, "quiz")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "quiz")
        return room, pids

    def test_quiz_privacy_and_validation(self):
        room, pids = self.start_quiz()
        self.assertEqual(len(room.quiz["questions"]), s.QUIZ_ROUND_QUESTIONS)
        for pid in pids:
            view = s.build_view(room, pid)
            self.assertEqual(view["phase"], "quiz")
            data = view["quiz"]
            self.assertEqual(data["index"], 0)
            self.assertEqual(data["total"], s.QUIZ_ROUND_QUESTIONS)
            self.assertEqual(len(data["options"]), 4)
            self.assertEqual(data["answeredIds"], [])
            self.assertFalse(data["youAnswered"])
            self.assertIsNone(data["myChoice"])
            self.assertNotIn("reveal", data)
            self.assertNotIn("correct", data)
            self.assertNotIn("correct", json.dumps(view["quiz"], ensure_ascii=False))
            self.assertNotIn("chat", view)
        self.fails(room, pids[0], "chat_send", text="привет")
        for bad in (None, "1", 1.0, True, -1, 4, [], {}):
            self.fails(room, pids[0], "quiz_answer", choice=bad)
        self.ok(room, pids[0], "quiz_answer", choice=0)
        self.fails(room, pids[0], "quiz_answer", choice=1)
        self.assertEqual(s.build_view(room, pids[0])["quiz"]["youAnswered"], True)
        self.assertTrue(s.build_view(room, pids[0])["quiz"]["myChoice"] == 0)
        self.fails(room, pids[1], "quiz_next")
        self.assertEqual(room.phase, "quiz")

    def test_quiz_full_round_scoring_and_next(self):
        room, pids = self.start_quiz()
        host = pids[0]
        total_expected = {pid: 0 for pid in pids}
        last_correct = {}
        for q_index in range(s.QUIZ_ROUND_QUESTIONS):
            question = room.quiz["questions"][q_index]
            correct = question["correct"]
            wrong = (correct + 1) % 4
            self.assertEqual(room.phase, "quiz")
            # первый отвечает верно, второй тоже верно, третий ошибается
            self.ok(room, pids[0], "quiz_answer", choice=correct)
            self.ok(room, pids[1], "quiz_answer", choice=correct)
            self.assertEqual(room.phase, "quiz")
            self.ok(room, pids[2], "quiz_answer", choice=wrong)
            self.assertEqual(room.phase, "quiz_reveal")
            self.assertIsNotNone(room.quiz["reveal"])
            self.assertEqual(room.quiz["reveal"]["correct"], correct)
            self.assertEqual(room.quiz["reveal"]["fastestId"], pids[0])
            rows = {row["playerId"]: row for row in room.quiz["reveal"]["answers"]}
            self.assertEqual(rows[pids[0]]["points"], s.QUIZ_BASE_POINTS + s.QUIZ_SPEED_BONUS)
            self.assertEqual(rows[pids[1]]["points"], s.QUIZ_BASE_POINTS)
            self.assertEqual(rows[pids[2]]["points"], 0)
            self.assertTrue(rows[pids[0]]["correct"])
            self.assertFalse(rows[pids[2]]["correct"])
            total_expected[pids[0]] += s.QUIZ_BASE_POINTS + s.QUIZ_SPEED_BONUS
            total_expected[pids[1]] += s.QUIZ_BASE_POINTS
            last_correct = question
            for pid in pids:
                view = s.build_view(room, pid)
                self.assertEqual(view["phase"], "quiz_reveal")
                self.assertEqual(view["quiz"]["reveal"]["correct"], correct)
                self.assertEqual(view["quiz"]["options"], question["options"])
            self.assertFalse(self.act(room, pids[1], "quiz_next")["ok"])
            self.assertTrue(self.act(room, host, "quiz_next")["ok"])
            if q_index + 1 < s.QUIZ_ROUND_QUESTIONS:
                self.assertEqual(room.phase, "quiz")
                self.assertEqual(room.quiz["index"], q_index + 1)
                self.assertEqual(room.quiz["answers"], {})
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "quiz_done")
        self.assertEqual({pid: room.players[pid]["score"] for pid in pids}, total_expected)
        view = s.build_view(room, host)
        self.assertEqual(view["result"]["game"], "quiz")
        self.assertEqual(view["result"]["questionsCount"], s.QUIZ_ROUND_QUESTIONS)
        self.assertEqual(view["result"]["correctCounts"][pids[0]], s.QUIZ_ROUND_QUESTIONS)
        self.assertEqual(view["result"]["correctCounts"][pids[2]], 0)
        self.assertEqual(view["result"]["deltas"], total_expected)
        self.assertNotIn("quiz", view)

        # «Ещё раунд» начинает новую викторину, очки сохраняются
        self.ok(room, host, "next_round")
        self.assertEqual((room.phase, room.round), ("quiz", 2))
        self.assertEqual(room.quiz["index"], 0)
        self.assertEqual({pid: room.players[pid]["score"] for pid in pids}, total_expected)
        with s.ROOMS_LOCK:
            s.finish_quiz_locked(room)
        self.ok(room, host, "to_lobby")
        self.assertIsNone(room.quiz)
        self.assertTrue(all(p["score"] == 0 for p in room.players.values()))

    def test_quiz_timeouts_and_offline(self):
        room, pids = self.start_quiz()
        q0 = room.quiz["questions"][0]
        self.ok(room, pids[0], "quiz_answer", choice=q0["correct"])
        # остальные не отвечают — таймер раскрывает вопрос
        s.on_quiz_question_timeout(room)
        self.assertEqual(room.phase, "quiz_reveal")
        self.assertEqual(room.quiz["reveal"]["fastestId"], pids[0])
        self.assertEqual(room.quiz["reveal"]["answers"][1]["choice"], None)
        # таймер раскрытия ведёт к следующему вопросу
        s.on_quiz_reveal_timeout(room)
        self.assertEqual(room.phase, "quiz")
        self.assertEqual(room.quiz["index"], 1)
        # отключение последнего неответившего раскрывает вопрос досрочно
        q1 = room.quiz["questions"][1]
        self.ok(room, pids[0], "quiz_answer", choice=q1["correct"])
        self.ok(room, pids[1], "quiz_answer", choice=q1["correct"])
        room.clients.pop(pids[2])
        with s.ROOMS_LOCK:
            s.handle_player_offline_locked(room, pids[2])
        self.assertEqual(room.phase, "quiz_reveal")
        self.assertTrue(room.clients.get(pids[0]))

    # ---------- «Буквы» ----------

    def start_letters(self):
        room, pids = self.room(3, "letters")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "letters")
        return room, pids

    def test_letters_privacy_and_guess(self):
        room, pids = self.start_letters()
        ls = room.letters
        word0 = ls["words"][0]
        scrambled = ls["scrambles"][0]
        self.assertEqual(sorted(scrambled.lower()), sorted(word0.lower()))
        self.assertNotEqual(scrambled.lower(), word0.lower())
        for pid in pids:
            view = s.build_view(room, pid)
            self.assertEqual(view["phase"], "letters")
            data = view["letters"]
            self.assertEqual(data["index"], 0)
            self.assertEqual(data["total"], s.LETTERS_ROUND_WORDS)
            self.assertEqual(data["scrambled"], scrambled)
            self.assertNotIn("reveal", data)
            self.assertNotIn(word0, json.dumps(data, ensure_ascii=False).lower())
        # неверная версия остаётся в чате и не завершает слово
        self.ok(room, pids[1], "chat_send", text="неправильное слово")
        self.assertEqual(room.phase, "letters")
        self.assertEqual(room.players[pids[1]]["score"], 0)
        # правильная версия с регистром и пунктуацией засчитывается
        self.ok(room, pids[2], "chat_send", text=f"  Это {word0.upper()}!!! ")
        self.assertEqual(room.phase, "letters_reveal")
        self.assertEqual(ls["reveal"]["word"], word0)
        self.assertEqual(ls["reveal"]["solvedBy"], pids[2])
        self.assertEqual(room.players[pids[2]]["score"], s.LETTERS_POINTS)
        self.assertEqual(room.deltas[pids[2]], s.LETTERS_POINTS)
        self.assertEqual(s.build_view(room, pids[0])["letters"]["reveal"]["solvedBy"], pids[2])
        # во время показа слова оно уже доступно всем, а повторные ответы ничего не меняют
        self.ok(room, pids[0], "chat_send", text=word0)
        self.assertEqual(room.phase, "letters_reveal")
        self.assertEqual(room.players[pids[0]]["score"], 0)

        # следующее слово — только хост
        self.fails(room, pids[1], "letters_next")
        self.ok(room, pids[0], "letters_next")
        self.assertEqual(room.phase, "letters")
        self.assertEqual(room.letters["index"], 1)
        self.assertEqual(room.letters["words"][1], ls["words"][1])

        # таймер: никто не угадал — переходим к показу без очков
        s.on_letters_timeout(room)
        self.assertEqual(room.phase, "letters_reveal")
        self.assertIsNone(room.letters["reveal"]["solvedBy"])
        self.assertEqual(room.players[pids[0]]["score"], 0)
        s.on_letters_reveal_timeout(room)
        self.assertEqual(room.letters["index"], 2)
        self.assertEqual(room.phase, "letters")

        # добиваем оставшиеся слова и выходим в результат
        while room.phase != "result":
            if room.phase == "letters":
                s.on_letters_timeout(room)
            elif room.phase == "letters_reveal":
                s.on_letters_reveal_timeout(room)
        self.assertEqual(room.outcome, "letters_done")
        view = s.build_view(room, pids[0])
        result = view["result"]
        self.assertEqual(result["game"], "letters")
        self.assertEqual(len(result["results"]), s.LETTERS_ROUND_WORDS)
        self.assertEqual(result["results"][0], {"word": word0, "solvedBy": pids[2]})
        self.assertEqual(result["results"][1]["solvedBy"], None)
        self.assertEqual(result["deltas"][pids[2]], s.LETTERS_POINTS)
        self.assertNotIn("letters", view)

        self.ok(room, pids[0], "next_round")
        self.assertEqual((room.phase, room.round), ("letters", 2))
        self.assertEqual(room.letters["index"], 0)
        with s.ROOMS_LOCK:
            s.finish_letters_locked(room)
        self.ok(room, pids[0], "to_lobby")
        self.assertIsNone(room.letters)


if __name__ == "__main__":
    unittest.main()
