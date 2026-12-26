"""«Кто из нас?», «Блиц», «Данетка» и «Фанты»."""

import json
import queue
import unittest

from test_server import s


class FunGamesTests(unittest.TestCase):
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

    def test_fun_content(self):
        self.assertTrue({"who", "blitz", "riddle", "fanta"} <= set(s.GAMES))
        self.assertGreaterEqual(len(s.WHO_PROMPTS), 25)
        self.assertEqual(len(s.WHO_PROMPTS), len(set(s.WHO_PROMPTS)))
        self.assertGreaterEqual(len(s.BLITZ_QUESTIONS), 30)
        self.assertEqual(len(s.BLITZ_QUESTIONS), len(set(q["q"] for q in s.BLITZ_QUESTIONS)))
        for q in s.BLITZ_QUESTIONS:
            self.assertTrue(q["q"].strip())
            self.assertTrue(q["answers"])
            self.assertTrue(all(a == a.strip().lower() for a in q["answers"]), q)
        self.assertGreaterEqual(len(s.RIDDLES), 10)
        self.assertEqual(len(s.RIDDLES), len(set(r["q"] for r in s.RIDDLES)))
        for r in s.RIDDLES:
            self.assertTrue(r["q"].strip() and r["a"].strip())
        self.assertGreaterEqual(len(s.FANTA_TASKS), 30)
        self.assertEqual(len(s.FANTA_TASKS), len(set(s.FANTA_TASKS)))

    # ---------- «Кто из нас?» ----------

    def start_who(self):
        room, pids = self.room(3, "who")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "who_vote")
        return room, pids

    def test_who_vote_privacy_and_scoring(self):
        room, pids = self.start_who()
        host, p1, p2 = pids
        for pid in pids:
            view = s.build_view(room, pid)
            data = view["who"]
            self.assertEqual(data["index"], 0)
            self.assertEqual(data["total"], s.WHO_ROUND_PROMPTS)
            self.assertIsNone(data["myVote"])
            self.assertNotIn("reveal", data)
            self.assertNotIn("votes", data)
            self.assertNotIn("chat", view)
        self.fails(room, host, "chat_send", text="привет")
        self.fails(room, host, "who_vote", target=host)
        self.fails(room, host, "who_vote", target="nobody")
        self.fails(room, host, "who_vote", target=None)
        self.ok(room, host, "who_vote", target=p1)
        self.ok(room, p1, "who_vote", target=p2)
        self.assertEqual(room.phase, "who_vote")
        self.assertEqual(s.build_view(room, host)["who"]["votedCount"], 2)
        self.ok(room, p2, "who_vote", target=p1)
        self.assertEqual(room.phase, "who_reveal")
        view = s.build_view(room, host)
        rv = view["who"]["reveal"]
        self.assertEqual(rv["counts"][p1], 2)
        self.assertEqual(rv["counts"][p2], 1)
        self.assertEqual(rv["top"], [p1])
        self.assertEqual(len(rv["rows"]), 3)
        self.assertEqual(room.players[p1]["score"], 2)
        self.assertEqual(room.players[p2]["score"], 1)
        self.assertEqual(room.deltas[p1], 2)
        self.assertFalse(self.act(room, p1, "who_next")["ok"])
        self.ok(room, host, "who_next")
        self.assertEqual(room.phase, "who_vote")
        self.assertEqual(room.who["index"], 1)
        self.assertEqual(room.who["votes"], {})
        self.assertEqual(room.players[p1]["score"], 2)

        for _ in range(s.WHO_ROUND_PROMPTS - 1):
            s.on_who_vote_timeout(room)
            self.assertEqual(room.phase, "who_reveal")
            s.on_who_reveal_timeout(room)
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "who_done")
        result = s.build_view(room, host)["result"]
        self.assertEqual(result["game"], "who")
        self.assertEqual(result["promptsCount"], s.WHO_ROUND_PROMPTS)
        self.ok(room, host, "to_lobby")
        self.assertIsNone(room.who)

    def test_who_offline_completes_vote(self):
        room, pids = self.start_who()
        self.ok(room, pids[0], "who_vote", target=pids[1])
        self.ok(room, pids[1], "who_vote", target=pids[0])
        room.clients.pop(pids[2])
        with s.ROOMS_LOCK:
            s.handle_player_offline_locked(room, pids[2])
        self.assertEqual(room.phase, "who_reveal")

    # ---------- «Блиц» ----------

    def start_blitz(self):
        room, pids = self.room(3, "blitz")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "blitz")
        return room, pids

    def test_blitz_chat_answer_and_round(self):
        room, pids = self.start_blitz()
        host, p1, p2 = pids
        q = room.blitz["questions"][0]
        for pid in pids:
            view = s.build_view(room, pid)
            data = view["blitz"]
            self.assertEqual(data["index"], 0)
            self.assertEqual(data["total"], s.BLITZ_ROUND_QUESTIONS)
            self.assertEqual(data["question"], q["q"])
            self.assertNotIn("answers", data)
            self.assertNotIn("reveal", data)
            for ans in q["answers"]:
                self.assertNotIn(ans, json.dumps(data, ensure_ascii=False).lower())
        self.ok(room, host, "chat_send", text="не знаю")
        self.assertEqual(room.phase, "blitz")
        self.ok(room, p1, "chat_send", text=f"  Это {q['answers'][0].upper()}!! ")
        self.assertEqual(room.phase, "blitz_reveal")
        self.assertEqual(room.players[p1]["score"], s.BLITZ_POINTS)
        view = s.build_view(room, host)
        rv = view["blitz"]["reveal"]
        self.assertEqual(rv["winnerId"], p1)
        self.assertEqual(rv["points"], s.BLITZ_POINTS)
        self.assertEqual(rv["answers"], q["answers"])
        # ответ после раскрытия не даёт очков
        self.ok(room, p2, "chat_send", text=q["answers"][0])
        self.assertEqual(room.players[p2]["score"], 0)
        self.assertFalse(self.act(room, p1, "blitz_next")["ok"])
        self.ok(room, host, "blitz_next")
        self.assertEqual(room.phase, "blitz")
        self.assertEqual(room.blitz["index"], 1)
        while room.phase != "result":
            if room.phase == "blitz":
                s.on_blitz_timeout(room)
            elif room.phase == "blitz_reveal":
                s.on_blitz_reveal_timeout(room)
        self.assertEqual(room.outcome, "blitz_done")
        self.assertEqual(room.deltas[p1], s.BLITZ_POINTS)
        result = s.build_view(room, host)["result"]
        self.assertEqual(result["game"], "blitz")
        self.assertEqual(len(result["results"]), s.BLITZ_ROUND_QUESTIONS)
        self.assertEqual(result["results"][1]["winnerId"], None)
        self.assertNotIn("blitz", s.build_view(room, host))
        self.ok(room, host, "next_round")
        self.assertEqual((room.phase, room.round), ("blitz", 2))
        self.assertEqual(room.blitz["index"], 0)
        with s.ROOMS_LOCK:
            s.finish_blitz_locked(room)
        self.ok(room, host, "to_lobby")
        self.assertIsNone(room.blitz)

    def test_blitz_timeout(self):
        room, pids = self.start_blitz()
        s.on_blitz_timeout(room)
        self.assertEqual(room.phase, "blitz_reveal")
        self.assertIsNone(room.blitz["reveal"]["winnerId"])
        self.assertTrue(all(p["score"] == 0 for p in room.players.values()))
        s.on_blitz_reveal_timeout(room)
        self.assertEqual(room.phase, "blitz")
        self.assertEqual(room.blitz["index"], 1)

    # ---------- «Данетка» ----------

    def test_riddle_only_host_sees_answer(self):
        room, pids = self.room(3, "riddle")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "riddle")
        host, p1, p2 = pids
        host_view = s.build_view(room, host)
        self.assertEqual(host_view["riddle"]["question"], room.riddle["q"])
        self.assertEqual(host_view["riddle"]["answer"], room.riddle["a"])
        for pid in (p1, p2):
            view = s.build_view(room, pid)
            self.assertEqual(view["riddle"]["question"], room.riddle["q"])
            self.assertNotIn("answer", view["riddle"])
            self.assertNotIn(room.riddle["a"], json.dumps(view["riddle"], ensure_ascii=False))
        self.assertTrue(s.build_view(room, host).get("chat") == [])
        self.ok(room, p1, "chat_send", text="Это связано с погодой?")
        self.assertFalse(self.act(room, p1, "riddle_reveal")["ok"])
        self.deferred = False
        self.ok(room, host, "riddle_reveal")
        self.assertEqual(room.phase, "result")
        self.assertEqual(room.outcome, "riddle_revealed")
        result = s.build_view(room, p1)["result"]
        self.assertEqual(result["game"], "riddle")
        self.assertEqual(result["question"], host_view["riddle"]["question"])
        self.assertEqual(result["answer"], host_view["riddle"]["answer"])
        self.assertTrue(all(p["score"] == 0 for p in room.players.values()))
        old = room.riddle["q"]
        self.ok(room, host, "next_round")
        self.assertEqual(room.phase, "riddle")
        self.assertNotEqual(room.riddle["q"], old)
        self.assertEqual(room.chat, [])
        with s.ROOMS_LOCK:
            s.finish_riddle_locked(room)
        self.ok(room, host, "to_lobby")
        self.assertIsNone(room.riddle)

    # ---------- «Фанты» ----------

    def start_fanta(self):
        room, pids = self.room(3, "fanta")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "fanta")
        return room, pids

    def test_fanta_done_and_skip(self):
        room, pids = self.start_fanta()
        host = pids[0]
        current = room.fanta["playerId"]
        self.assertIn(current, pids)
        for pid in pids:
            view = s.build_view(room, pid)
            data = view["fanta"]
            self.assertEqual(data["index"], 0)
            self.assertEqual(data["total"], s.FANTA_ROUND_TASKS)
            self.assertEqual(data["task"], room.fanta["tasks"][0])
            self.assertEqual(data["youAct"], pid == current)
            self.assertNotIn("reveal", data)
            self.assertNotIn("chat", view)
        self.fails(room, host, "chat_send", text="привет")
        other = next(pid for pid in pids if pid != current)
        if other != host:
            self.fails(room, other, "fanta_done", done=True)
            self.fails(room, other, "fanta_done", done=False)
        self.fails(room, current, "fanta_next")
        self.ok(room, current, "fanta_done", done=True)
        self.assertEqual(room.phase, "fanta_reveal")
        self.assertEqual(room.players[current]["score"], 1)
        self.assertEqual(room.deltas[current], 1)
        rv = s.build_view(room, host)["fanta"]["reveal"]
        self.assertTrue(rv["done"])
        self.assertEqual(rv["playerId"], current)
        non_host = next(pid for pid in pids if pid not in (host, current))
        self.fails(room, non_host, "fanta_next")
        self.ok(room, host, "fanta_next")
        self.assertEqual(room.phase, "fanta")
        self.assertEqual(room.fanta["index"], 1)
        self.assertNotEqual(room.fanta["playerId"], current)
        # хост может пропустить фант другого игрока, текущий — тоже
        second = room.fanta["playerId"]
        if second == host:
            self.ok(room, second, "fanta_done", done=False)
        else:
            self.ok(room, host, "fanta_done", done=False)
        self.assertEqual(room.phase, "fanta_reveal")
        self.assertEqual(room.players[second]["score"], 0 if second != current else 1)
        self.assertFalse(s.build_view(room, host)["fanta"]["reveal"]["done"])

        while room.phase != "result":
            if room.phase == "fanta":
                s.on_fanta_timeout(room)
            elif room.phase == "fanta_reveal":
                s.on_fanta_reveal_timeout(room)
        self.assertEqual(room.outcome, "fanta_done")
        result = s.build_view(room, host)["result"]
        self.assertEqual(result["game"], "fanta")
        self.assertEqual(len(result["results"]), s.FANTA_ROUND_TASKS)
        self.assertEqual(len(result["results"]), sum(1 for _ in room.fanta["tasks"]))
        self.assertEqual(result["deltas"][current], 1)
        with s.ROOMS_LOCK:
            s.finish_fanta_locked(room)
        self.ok(room, host, "to_lobby")
        self.assertIsNone(room.fanta)


if __name__ == "__main__":
    unittest.main()
