"""Юнит-тесты игровой логики сервера «Шпион» (без поднятия HTTP-сервера).

Запуск из папки spy-lan:
    python3 -m unittest discover -s tests -v
"""

import importlib.util
import json
import os
import queue
import sys
import time
import unittest
from unittest.mock import patch

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = importlib.util.spec_from_file_location("spy_server", os.path.join(BASE_DIR, "server.py"))
s = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(s)


def wait_until(predicate, timeout=3.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if predicate():
            return True
        time.sleep(0.02)
    return predicate()


def clear_queues(room):
    for queues in room.clients.values():
        for q in queues:
            while True:
                try:
                    q.get_nowait()
                except queue.Empty:
                    break


def queued_payloads(q):
    return list(q.queue)


class SpyServerTests(unittest.TestCase):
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

    # ---------- вспомогательные методы ----------

    def create_room(self, host_name="Хост", extra_names=(), online=True):
        res = s.handle_action({"action": "create", "name": host_name})
        self.assertTrue(res["ok"], res)
        code = res["room"]
        pids = [res["player"]]
        for name in extra_names:
            joined = s.handle_action({"action": "join", "room": code, "name": name})
            self.assertTrue(joined["ok"], joined)
            pids.append(joined["player"])
        room = s.ROOMS[code]
        if online:
            for pid in pids:
                room.clients[pid] = [queue.Queue()]
        return room, pids

    def act(self, room, pid, action, **extra):
        payload = {"action": action, "room": room.code, "player": pid}
        payload.update(extra)
        return s.handle_action(payload)

    def start_roles(self, room, pids):
        res = self.act(room, pids[0], "start_game")
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "roles")
        return room.spy_id

    def goto_discuss(self, room, pids):
        for pid in pids:
            res = self.act(room, pid, "ready")
            self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "discuss")

    def goto_voting(self, room, pids):
        self.goto_discuss(room, pids)
        res = self.act(room, pids[0], "end_discussion")
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "voting")

    def catch_spy(self, room, pids):
        """Все, кроме шпиона, голосуют за шпиона; шпион — за первого мирного."""
        if room.phase == "lobby":
            self.start_roles(room, pids)
        self.goto_voting(room, pids)
        spy_id = room.spy_id
        local = next(pid for pid in pids if pid != spy_id)
        for pid in pids:
            target = local if pid == spy_id else spy_id
            res = self.act(room, pid, "vote", target=target)
            self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "spy_guess")
        return spy_id

    # ---------- контент ----------

    def test_content_packs(self):
        ids = [pack["id"] for pack in s.PACKS]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertGreaterEqual(len(s.PACKS), 4)
        words = []
        for pack in s.PACKS:
            self.assertTrue(pack["words"])
            self.assertTrue(pack["title"] and pack["emoji"] and pack["description"])
            for word in pack["words"]:
                self.assertEqual(word, word.strip())
                self.assertGreater(len(word), 1)
            words.extend(pack["words"])
        self.assertEqual(len(words), len(set(words)), "Слова не должны повторяться между колодами")
        self.assertEqual(sum(meta["count"] for meta in s.PACKS_META), len(words))
        for pack in s.PACKS:
            self.assertIn(pack["id"], {"tiktok", "marvel", "pop", "russian"})

    # ---------- создание, вход, имена ----------

    def test_create_and_join_validation(self):
        self.assertFalse(s.handle_action({"action": "create", "name": "   "})["ok"])
        self.assertFalse(s.handle_action({"action": "create", "name": "а" * 17})["ok"])

        res = s.handle_action({"action": "create", "name": "  Аня   Иванова "})
        self.assertTrue(res["ok"])
        self.assertEqual(res["name"], "Аня Иванова")
        self.assertTrue(res["host"])
        code = res["room"]
        host = res["player"]
        self.assertEqual(len(code), 4)
        self.assertTrue(all(ch in s.ROOM_ALPHABET for ch in code))
        room = s.ROOMS[code]

        # несуществующая комната и неверный код
        bad = s.handle_action({"action": "join", "room": "ZZZZ" if code != "ZZZZ" else "YYYY", "name": "Борис"})
        self.assertFalse(bad["ok"])
        self.assertIn("не найдена", bad["error"].lower())
        self.assertFalse(s.handle_action({"action": "join", "room": "AB", "name": "Борис"})["ok"])
        self.assertFalse(s.handle_action({"action": "join", "room": code, "name": " "})["ok"])

        # дубликат имени без учёта регистра
        dup = s.handle_action({"action": "join", "room": code, "name": "аня иванова"})
        self.assertFalse(dup["ok"])
        self.assertIn("уже есть игрок", dup["error"].lower())

        # успешный вход: код в нижнем регистре и с пробелами
        joined = s.handle_action({"action": "join", "room": " " + code.lower() + " ", "name": "Борис"})
        self.assertTrue(joined["ok"], joined)
        self.assertFalse(joined["host"])
        self.assertEqual(room.order, [host, joined["player"]])
        self.assertFalse(room.is_online(host))

        # онлайн появляется только после SSE-подключения
        view_host = s.build_view(room, host)
        self.assertFalse(view_host["players"][0]["online"])
        room.clients[host] = [queue.Queue()]
        self.assertTrue(s.build_view(room, host)["players"][0]["online"])

        # лимит игроков
        for i in range(10):
            r = s.handle_action({"action": "join", "room": code, "name": f"Игрок {i + 1}"})
            self.assertTrue(r["ok"], (i, r))
        self.assertEqual(len(room.order), s.MAX_PLAYERS)
        extra = s.handle_action({"action": "join", "room": code, "name": "Тринадцатый"})
        self.assertFalse(extra["ok"])
        self.assertIn("максимум", extra["error"].lower())

    # ---------- настройки и старт ----------

    def test_settings_and_start_permissions(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host, a, b = pids

        # не-хост не может менять настройки
        self.assertFalse(self.act(room, a, "set_packs", packs=["tiktok"])["ok"])
        self.assertFalse(self.act(room, a, "set_time", seconds=300)["ok"])
        self.assertFalse(self.act(room, a, "start_game")["ok"])

        # валидация тем и времени
        self.assertFalse(self.act(room, host, "set_packs", packs=[])["ok"])
        self.assertFalse(self.act(room, host, "set_packs", packs=["unknown"])["ok"])
        self.assertTrue(self.act(room, host, "set_packs", packs=["tiktok", "tiktok", "unknown"])["ok"])
        self.assertEqual(room.packs, ["tiktok"])
        self.assertTrue(self.act(room, host, "set_time", seconds=300)["ok"])
        self.assertEqual(room.discuss_seconds, 300)
        self.assertFalse(self.act(room, host, "set_time", seconds=999)["ok"])
        self.assertEqual(room.discuss_seconds, 300)

        view = s.build_view(room, a)
        self.assertEqual(view["settings"], {"packs": ["tiktok"], "discussSeconds": 300})
        self.assertEqual(view["you"], {"id": a, "isHost": False})

        # после старта настройки менять нельзя
        self.assertTrue(self.act(room, host, "start_game")["ok"])
        self.assertEqual(room.phase, "roles")
        self.assertFalse(self.act(room, host, "set_packs", packs=["marvel"])["ok"])

    def test_start_requires_three_online_players(self):
        room, pids = self.create_room("Хост", ["Аня"])
        res = self.act(room, pids[0], "start_game")
        self.assertFalse(res["ok"])
        self.assertIn("хотя бы 3", res["error"].lower())

        # третий игрок есть, но не подключился
        joined = s.handle_action({"action": "join", "room": room.code, "name": "Борис"})
        self.assertTrue(joined["ok"])
        res = self.act(room, pids[0], "start_game")
        self.assertFalse(res["ok"])
        self.assertIn("не все игроки в сети", res["error"].lower())
        self.assertEqual(room.phase, "lobby")

        # подключился — можно начинать
        room.clients[joined["player"]] = [queue.Queue()]
        res = self.act(room, pids[0], "start_game")
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "roles")

    # ---------- роли и приватность ----------

    def test_roles_and_secret_privacy(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис", "Вика"])
        host = pids[0]
        self.assertTrue(self.act(room, host, "set_packs", packs=["marvel"])["ok"])
        spy_id = self.start_roles(room, pids)
        self.assertIn(spy_id, pids)
        self.assertEqual(room.round, 1)
        self.assertIsNotNone(room.secret)
        self.assertEqual(room.secret["pack_id"], "marvel")
        word = room.secret["word"]
        self.assertIn(word, s.PACKS_BY_ID["marvel"]["words"])

        # шпион не получает слово; мирные получают одно и то же слово
        for pid in pids:
            view = s.build_view(room, pid)
            self.assertEqual(view["phase"], "roles")
            self.assertEqual(view["type"], "state")
            self.assertEqual(view["you"]["isHost"], pid == host)
            self.assertEqual(sorted(view["roundOrder"]), sorted(pids))
            self.assertEqual(view["readyIds"], [])
            self.assertFalse(view["youReady"])
            if pid == spy_id:
                self.assertTrue(view["role"]["isSpy"])
                self.assertEqual(view["role"]["packTitle"], "Марвел")
                self.assertNotIn("word", view["role"])
                self.assertNotIn(word, json.dumps(view, ensure_ascii=False))
            else:
                self.assertFalse(view["role"]["isSpy"])
                self.assertEqual(view["role"]["word"], word)
                self.assertEqual(view["role"]["packTitle"], "Марвел")

        # готовность: пока не все — остаёмся в ролях
        for pid in pids[:-1]:
            res = self.act(room, pid, "ready")
            self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "roles")
        self.assertTrue(s.build_view(room, pids[0])["youReady"])
        self.assertEqual(len(s.build_view(room, pids[0])["readyIds"]), len(pids) - 1)

        # последний готов — обсуждение
        before = time.time()
        res = self.act(room, pids[-1], "ready")
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "discuss")
        self.assertIsNotNone(room.phase_end_at)
        self.assertIsNotNone(room.timer)
        self.assertGreaterEqual(room.phase_end_at, int((before + room.discuss_seconds - 1) * 1000))
        # повторный ready идемпотентен
        self.assertTrue(self.act(room, pids[-1], "ready")["ok"])
        self.assertEqual(room.phase, "discuss")

        # в обсуждении шпион по-прежнему не видит слово, мирные видят
        for pid in pids:
            view = s.build_view(room, pid)
            self.assertEqual(view["phase"], "discuss")
            if pid == spy_id:
                self.assertNotIn(word, json.dumps(view, ensure_ascii=False))
            else:
                self.assertEqual(view["role"]["word"], word)
                self.assertIn(pid, view["roundOrder"])

    # ---------- обсуждение, таймер, голосование ----------

    def test_discussion_timer_moves_to_voting(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        room.discuss_seconds = 0.15  # ускоряем таймер для теста
        self.start_roles(room, pids)
        self.goto_discuss(room, pids)
        self.assertTrue(wait_until(lambda: room.phase == "voting", 2.0), "Таймер обсуждения должен перевести в голосование")
        self.assertIsNone(room.phase_end_at)
        self.assertEqual(room.votes, {})
        view = s.build_view(room, pids[0])
        self.assertEqual(view["phase"], "voting")
        self.assertEqual(view["myVote"], None)
        self.assertEqual(view["votersTotal"], 3)
        self.assertEqual(view["votedCount"], 0)

    def test_tie_vote_lets_spy_escape_and_next_round(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host = pids[0]
        spy_id = self.start_roles(room, pids)
        first_word = room.secret["word"]
        first_spy = spy_id

        self.goto_voting(room, pids)
        # каждый голосует за следующего по кругу — у всех по одному голосу
        for i, pid in enumerate(pids):
            res = self.act(room, pid, "vote", target=pids[(i + 1) % len(pids)])
            self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "spy_win_escape")
        self.assertIsNone(room.accused_id)

        # очки: шпион +2, остальные 0
        expected = {pid: (2 if pid == spy_id else 0) for pid in pids}
        self.assertEqual({pid: room.players[pid]["score"] for pid in pids}, expected)
        self.assertEqual(room.deltas, {pid: expected[pid] for pid in pids})

        # представление результата
        view = s.build_view(room, pids[0])
        res = view["result"]
        self.assertEqual(res["outcome"], "spy_win_escape")
        self.assertEqual(res["spyId"], spy_id)
        self.assertEqual(res["word"], first_word)
        self.assertEqual(len(res["votes"]), 3)

        # нельзя голосовать после завершения
        self.assertFalse(self.act(room, host, "vote", target=spy_id)["ok"])

        # только хост запускает следующий раунд
        self.assertFalse(self.act(room, pids[1], "next_round")["ok"])
        self.assertTrue(self.act(room, host, "next_round")["ok"])
        self.assertEqual(room.phase, "roles")
        self.assertEqual(room.round, 2)
        self.assertNotEqual(room.spy_id, first_spy, "Шпион не должен повторяться подряд")
        self.assertNotEqual(room.secret["word"], first_word, "Слово не должно повторяться подряд")
        # счёт сохраняется между раундами
        self.assertEqual({pid: room.players[pid]["score"] for pid in pids}, expected)

    # ---------- поимка шпиона и последний шанс ----------

    def test_caught_spy_wrong_guess_gives_locals_win(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис", "Вика"])
        host = pids[0]
        self.assertTrue(self.act(room, host, "set_packs", packs=["tiktok"])["ok"])
        spy_id = self.start_roles(room, pids)
        word = room.secret["word"]

        # готовность -> обсуждение -> досрочное голосование хостом
        self.goto_discuss(room, pids)
        self.assertFalse(self.act(room, pids[1], "end_discussion")["ok"])
        self.assertTrue(self.act(room, host, "end_discussion")["ok"])
        self.assertEqual(room.phase, "voting")
        self.assertFalse(self.act(room, host, "end_discussion")["ok"])

        # нельзя голосовать за себя / за несуществующего
        self.assertFalse(self.act(room, spy_id, "vote", target=spy_id)["ok"])
        self.assertFalse(self.act(room, host, "vote", target="nobody")["ok"])

        # все мирные против шпиона, шпион — против первого мирного
        local = next(pid for pid in pids if pid != spy_id)
        for pid in pids:
            target = local if pid == spy_id else spy_id
            res = self.act(room, pid, "vote", target=target)
            self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "spy_guess")
        self.assertEqual(room.accused_id, spy_id)
        self.assertIsNotNone(room.phase_end_at)
        self.assertEqual(len(room.guess_options), 4)
        self.assertIn(word, room.guess_options)
        self.assertEqual(len(set(room.guess_options)), 4)
        pack_words = set(s.PACKS_BY_ID["tiktok"]["words"])
        self.assertTrue(set(room.guess_options).issubset(pack_words))
        self.assertTrue(all(opt != word for opt in room.guess_options if opt != word))

        # шпион видит варианты, но не поле word; остальные не видят вариантов
        spy_view = s.build_view(room, spy_id)
        self.assertTrue(spy_view["youAreSpy"])
        self.assertEqual(set(spy_view["guessOptions"]), set(room.guess_options))
        self.assertNotIn("word", spy_view["role"])
        self.assertEqual(spy_view["role"]["word"] if "word" in spy_view["role"] else "", "")
        other_view = s.build_view(room, host if host != spy_id else pids[1])
        self.assertFalse(other_view["youAreSpy"])
        self.assertNotIn("guessOptions", other_view)

        # чужой не может угадывать, неверный вариант отклоняется
        not_spy = next(pid for pid in pids if pid != spy_id)
        self.assertFalse(self.act(room, not_spy, "spy_guess", choice=word)["ok"])
        self.assertFalse(self.act(room, spy_id, "spy_guess", choice="Несуществующее слово")["ok"])
        self.assertEqual(room.phase, "spy_guess")

        # неверный ответ
        wrong = next(opt for opt in room.guess_options if opt != word)
        res = self.act(room, spy_id, "spy_guess", choice=wrong)
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "locals_win")
        self.assertEqual(room.guess_choice, wrong)
        self.assertFalse(room.guess_correct)
        self.assertFalse(room.guess_timed_out)

        for pid in pids:
            expected_score = 0 if pid == spy_id else 1
            self.assertEqual(room.players[pid]["score"], expected_score)
            self.assertEqual(room.deltas[pid], expected_score)
        view = s.build_view(room, spy_id)
        self.assertEqual(view["result"]["outcome"], "locals_win")
        self.assertEqual(view["result"]["guessChoice"], wrong)
        self.assertEqual(view["result"]["word"], word)
        self.assertEqual(view["result"]["spyId"], spy_id)
        self.assertEqual(len(view["result"]["votes"]), len(pids))

    def test_caught_spy_correct_guess_steals_win(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        spy_id = self.catch_spy(room, pids)
        word = room.secret["word"]
        res = self.act(room, spy_id, "spy_guess", choice=word)
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "spy_win_guess")
        self.assertTrue(room.guess_correct)
        for pid in pids:
            self.assertEqual(room.players[pid]["score"], 2 if pid == spy_id else 0)
        view = s.build_view(room, pids[0])
        self.assertEqual(view["result"]["outcome"], "spy_win_guess")
        self.assertEqual(view["result"]["guessChoice"], word)
        # после результата угадывать уже нельзя
        self.assertFalse(self.act(room, spy_id, "spy_guess", choice=word)["ok"])

    def test_caught_spy_timeout_gives_locals_win(self):
        with patch.object(s, "SPY_GUESS_SECONDS", 0.15):
            room, pids = self.create_room("Хост", ["Аня", "Борис"])
            spy_id = self.catch_spy(room, pids)
            self.assertTrue(wait_until(lambda: room.phase == "result", 2.0), "Таймер последнего шанса должен сработать")
            self.assertEqual(room.outcome, "locals_win")
            self.assertTrue(room.guess_timed_out)
            self.assertIsNone(room.guess_choice)
            self.assertFalse(room.guess_correct)
            for pid in pids:
                self.assertEqual(room.players[pid]["score"], 0 if pid == spy_id else 1)

    # ---------- отключение игроков ----------

    def test_disconnect_in_roles_starts_discussion(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        self.start_roles(room, pids)
        self.assertTrue(self.act(room, pids[0], "ready")["ok"])
        self.assertTrue(self.act(room, pids[1], "ready")["ok"])
        self.assertEqual(room.phase, "roles")
        # третий игрок отвалился
        with s.ROOMS_LOCK:
            room.clients.pop(pids[2], None)
            s.handle_player_offline_locked(room, pids[2])
        self.assertEqual(room.phase, "discuss")

    def test_disconnect_during_voting_completes_vote(self):
        with patch.object(s, "SPY_GUESS_SECONDS", 0.15):
            room, pids = self.create_room("Хост", ["Аня", "Борис"])
            spy_id = self.start_roles(room, pids)
            self.goto_voting(room, pids)
            locals_ = [pid for pid in pids if pid != spy_id]
            for pid in locals_:
                self.assertTrue(self.act(room, pid, "vote", target=spy_id)["ok"])
            self.assertEqual(room.phase, "voting")  # шпион ещё не голосовал
            # шпион отключается — голоса оставшихся в сети уже собраны
            with s.ROOMS_LOCK:
                room.clients.pop(spy_id, None)
                s.handle_player_offline_locked(room, spy_id)
            self.assertEqual(room.phase, "spy_guess")
            self.assertEqual(room.accused_id, spy_id)
            # шпион не в сети — таймер последнего шанса истекает, победа компании
            self.assertTrue(wait_until(lambda: room.phase == "result", 2.0))
            self.assertEqual(room.outcome, "locals_win")
            self.assertTrue(room.guess_timed_out)

    # ---------- кик, выход, лобби ----------

    def test_kick_and_leave(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host, a, b = pids
        spy_id = self.start_roles(room, pids)
        # во время раунда выходить нельзя
        res = self.act(room, a, "leave")
        self.assertFalse(res["ok"])
        self.assertIn("идёт раунд", res["error"].lower())

        # возвращаемся в лобби для проверки кика
        with s.ROOMS_LOCK:
            s.finish_round_locked(room, "spy_win_escape")
            s.cancel_and_clear_round_locked(room)
            room.phase = "lobby"
            room.round = 0
            s.broadcast_locked(room)

        # не-хост не может кикать; хост не может кикнуть себя
        self.assertFalse(self.act(room, a, "kick", target=b)["ok"])
        self.assertFalse(self.act(room, host, "kick", target=host)["ok"])
        self.assertEqual(len(room.order), 3)

        clear_queues(room)
        q_b = room.clients[b][0]
        res = self.act(room, host, "kick", target=b)
        self.assertTrue(res["ok"], res)
        self.assertNotIn(b, room.players)
        self.assertNotIn(b, room.order)
        self.assertNotIn(b, room.clients)
        self.assertEqual(queued_payloads(q_b), [{"type": "kicked"}])
        self.assertFalse(self.act(room, b, "ready")["ok"])

        # гость выходит сам
        res = self.act(room, a, "leave")
        self.assertTrue(res["ok"])
        self.assertFalse(res["closed"])
        self.assertEqual(room.order, [host])

        # хост закрывает комнату — остальные получают событие closed
        p3 = s.handle_action({"action": "join", "room": room.code, "name": "Вика"})
        self.assertTrue(p3["ok"])
        room.clients[p3["player"]] = [queue.Queue()]
        q3 = room.clients[p3["player"]][0]
        code = room.code
        res = self.act(room, host, "leave")
        self.assertTrue(res["ok"])
        self.assertTrue(res["closed"])
        self.assertNotIn(code, s.ROOMS)
        self.assertEqual(queued_payloads(q3), [{"type": "closed", "reason": "host_left"}])

        # после закрытия комнаты действия невозможны
        self.assertFalse(self.act(room, p3["player"], "ready")["ok"])

    def test_back_to_lobby_and_result_controls(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host, a, b = pids
        spy_id = self.start_roles(room, pids)
        # завершаем раунд внутренним вызовом, чтобы проверить экран результата
        with s.ROOMS_LOCK:
            s.finish_round_locked(room, "locals_win")
            s.broadcast_locked(room)
        self.assertEqual(room.phase, "result")
        for pid in pids:
            self.assertEqual(room.players[pid]["score"], 0 if pid == spy_id else 1)

        # следующий раунд не запускается, если кто-то не в сети
        with s.ROOMS_LOCK:
            room.clients.pop(b, None)
        res = self.act(room, host, "next_round")
        self.assertFalse(res["ok"])
        self.assertIn("не все игроки в сети", res["error"].lower())
        res = self.act(room, host, "to_lobby")
        self.assertTrue(res["ok"], res)
        self.assertEqual(room.phase, "lobby")
        self.assertEqual(room.round, 0)
        self.assertTrue(all(p["score"] == 0 for p in room.players.values()))
        self.assertIsNone(room.secret)
        self.assertIsNone(room.spy_id)
        self.assertEqual(room.order, [host, a, b])

        # вернём игрока в сеть и проверим, что завершить игру может только хост
        room.clients[b] = [queue.Queue()]
        self.start_roles(room, pids)
        with s.ROOMS_LOCK:
            s.finish_round_locked(room, "spy_win_escape")
            s.broadcast_locked(room)
        self.assertFalse(self.act(room, a, "to_lobby")["ok"])
        self.assertFalse(self.act(room, pids[1], "next_round")["ok"])

    def test_cleanup_rooms(self):
        fresh = s.handle_action({"action": "create", "name": "Свежая"})
        room_fresh = s.ROOMS[fresh["room"]]
        old = s.handle_action({"action": "create", "name": "Старая"})
        room_old = s.ROOMS[old["room"]]
        room_old.created_at -= s.ROOM_MAX_AGE_SECONDS + 10
        q = queue.Queue()
        room_old.clients[fresh["player"]] = [q]
        with s.ROOMS_LOCK:
            s.cleanup_rooms_locked()
        self.assertNotIn(old["room"], s.ROOMS)
        self.assertIn(fresh["room"], s.ROOMS)
        self.assertTrue(any(item.get("type") == "closed" for item in queued_payloads(q)))

        # пустая свежая комната удаляется только после долгого простоя
        room_fresh.last_activity = time.time() - s.ROOM_IDLE_SECONDS - 5
        with s.ROOMS_LOCK:
            s.cleanup_rooms_locked()
        self.assertNotIn(fresh["room"], s.ROOMS)

    # ---------- чат ----------

    def test_chat_in_lobby_and_cleared_on_start(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host, a, b = pids

        # пустой/слишком длинный/нестроковый текст отклоняются
        self.assertFalse(self.act(room, host, "chat_send", text="   ")["ok"])
        self.assertFalse(self.act(room, host, "chat_send", text=123)["ok"])
        self.assertFalse(self.act(room, host, "chat_send", text="а" * (s.CHAT_MAX_LEN + 1))["ok"])
        self.assertFalse(self.act(room, "unknown", "chat_send", text="привет")["ok"])
        self.assertEqual(room.chat, [])

        # пробелы и переводы строк нормализуются, HTML остаётся текстом
        res = self.act(room, host, "chat_send", text="  Привет,\n   народ!  <b>Как дела?</b>  ")
        self.assertTrue(res["ok"], res)
        self.assertEqual(len(room.chat), 1)
        msg = room.chat[0]
        self.assertEqual(msg["id"], 1)
        self.assertEqual(msg["senderId"], host)
        self.assertEqual(msg["senderName"], "Хост")
        self.assertEqual(msg["text"], "Привет, народ! <b>Как дела?</b>")
        self.assertEqual(msg["round"], 0)
        self.assertEqual(msg["phase"], "lobby")
        self.assertIsInstance(msg["ts"], int)

        res2 = self.act(room, b, "chat_send", text="Привет!")
        self.assertTrue(res2["ok"], res2)
        self.assertEqual([m["id"] for m in room.chat], [1, 2])

        # сообщение видят все игроки комнаты, включая отправителя
        for pid in pids:
            view = s.build_view(room, pid)
            self.assertEqual(len(view["chat"]), 2)
            self.assertEqual(view["chat"][0]["text"], "Привет, народ! <b>Как дела?</b>")
            self.assertEqual(view["chat"][1]["senderName"], "Борис")

        # максимальная длина в 300 символов принимается
        long_text = "я" * s.CHAT_MAX_LEN
        self.assertTrue(self.act(room, a, "chat_send", text=long_text)["ok"])
        self.assertEqual(len(room.chat[-1]["text"]), s.CHAT_MAX_LEN)

        # старт игры очищает чат; в ролях чат недоступен и не отправляется
        self.assertTrue(self.act(room, host, "start_game")["ok"])
        self.assertEqual(room.phase, "roles")
        self.assertNotIn("chat", s.build_view(room, host))
        self.assertEqual(room.chat, [])
        denied = self.act(room, host, "chat_send", text="успеем поболтать")
        self.assertFalse(denied["ok"])
        self.assertIn("обсуждение", denied["error"].lower())

        self.goto_discuss(room, pids)
        view = s.build_view(room, host)
        self.assertEqual(view["chat"], [])
        spy_id = room.spy_id
        self.assertTrue(self.act(room, spy_id, "chat_send", text="Я не шпион, честно")["ok"])
        self.assertEqual(len(room.chat), 1)
        self.assertEqual(room.chat[0]["phase"], "discuss")
        self.assertEqual(room.chat[0]["round"], 1)
        self.assertEqual(room.chat[0]["id"], 4)  # счётчик id продолжается
        for pid in pids:
            self.assertEqual(s.build_view(room, pid)["chat"][-1]["text"], "Я не шпион, честно")

    def test_chat_phase_rules_and_result_lobby_clearing(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host = pids[0]
        spy_id = self.start_roles(room, pids)
        # в ролях нельзя
        self.assertFalse(self.act(room, host, "chat_send", text="роль")["ok"])
        self.goto_discuss(room, pids)
        self.assertTrue(self.act(room, host, "chat_send", text="обсуждаем")["ok"])
        self.assertTrue(self.act(room, host, "end_discussion")["ok"])
        self.assertEqual(room.phase, "voting")
        # в голосовании чат ещё доступен
        self.assertTrue(self.act(room, spy_id, "chat_send", text="голосуем")["ok"])

        locals_ = [pid for pid in pids if pid != spy_id]
        for pid in pids:
            target = locals_[0] if pid == spy_id else spy_id
            self.assertTrue(self.act(room, pid, "vote", target=target)["ok"])
        self.assertEqual(room.phase, "spy_guess")
        # во время последнего шанса шпиона чат закрыт, чтобы никто не подсказывал
        self.assertNotIn("chat", s.build_view(room, host))
        denied = self.act(room, host, "chat_send", text="подсказка")
        self.assertFalse(denied["ok"])
        self.assertIn("недоступен", denied["error"].lower())

        word = room.secret["word"]
        wrong = next(opt for opt in room.guess_options if opt != word)
        self.assertTrue(self.act(room, spy_id, "spy_guess", choice=wrong)["ok"])
        self.assertEqual(room.phase, "result")
        self.assertTrue(self.act(room, host, "chat_send", text="gg")["ok"])
        result_chat = s.build_view(room, host)["chat"]
        self.assertEqual([m["text"] for m in result_chat], ["обсуждаем", "голосуем", "gg"])
        self.assertEqual(result_chat[-1]["phase"], "result")

        # возврат в лобби очищает чат
        self.assertTrue(self.act(room, host, "to_lobby")["ok"])
        self.assertEqual(room.phase, "lobby")
        self.assertEqual(room.chat, [])
        self.assertEqual(s.build_view(room, host)["chat"], [])
        self.assertTrue(self.act(room, host, "chat_send", text="новая игра")["ok"])

    def test_chat_history_and_view_limits(self):
        room, pids = self.create_room("Хост", ["Аня", "Борис"])
        host = pids[0]
        total = s.CHAT_HISTORY_LIMIT + 5
        for i in range(total):
            res = self.act(room, host, "chat_send", text=f"сообщение {i + 1}")
            self.assertTrue(res["ok"], res)
        self.assertEqual(len(room.chat), s.CHAT_HISTORY_LIMIT)
        self.assertEqual(room.chat[0]["id"], 6)
        self.assertEqual(room.chat[-1]["id"], total)
        view = s.build_view(room, host)
        self.assertEqual(len(view["chat"]), s.CHAT_VIEW_LIMIT)
        self.assertEqual(view["chat"][0]["id"], total - s.CHAT_VIEW_LIMIT + 1)
        self.assertEqual(view["chat"][-1]["id"], total)

    def test_chat_sanitizer(self):
        self.assertIsNone(s.sanitize_chat_text(None))
        self.assertIsNone(s.sanitize_chat_text(""))
        self.assertIsNone(s.sanitize_chat_text(" \n\t "))
        self.assertEqual(s.sanitize_chat_text("  привет\tмир\n"), "привет мир")
        self.assertEqual(s.sanitize_chat_text("а" * s.CHAT_MAX_LEN), "а" * s.CHAT_MAX_LEN)
        self.assertIsNone(s.sanitize_chat_text("а" * (s.CHAT_MAX_LEN + 1)))


if __name__ == "__main__":
    unittest.main()
