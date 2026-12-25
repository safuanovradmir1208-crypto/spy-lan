"""«Двойник», «Батл» и внешность персонажей.

Запуск из папки spy-lan:
    python3 -m unittest discover -s tests -v
"""

import json
import queue
import re
import unittest
from pathlib import Path

from test_server import s


class GamesTests(unittest.TestCase):
    def setUp(self):
        self.clean()

    def tearDown(self):
        self.clean()

    def clean(self):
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

    # ---------- контент ----------

    def test_double_content(self):
        self.assertGreaterEqual(len(s.DOUBLE_PACKS), 10)
        self.assertEqual(len(s.DOUBLE_PACKS_BY_ID), len(s.DOUBLE_PACKS))
        for pack in s.DOUBLE_PACKS:
            self.assertGreaterEqual(len(pack["pairs"]), 14, pack["id"])
            for pair in pack["pairs"]:
                self.assertEqual(len(pair), 2)
                self.assertNotEqual(*pair)
                for word in pair:
                    self.assertEqual(word, word.strip())
                    self.assertLessEqual(len(word), 40)
            keys = [frozenset(pair) for pair in pack["pairs"]]
            self.assertEqual(len(keys), len(set(keys)), pack["id"])

    def test_battle_content(self):
        texts = [text for text, _ in s.BATTLE_SETUPS]
        self.assertEqual(len(texts), len(set(texts)))
        self.assertGreaterEqual(len(texts), 24)
        for text, rhymes in s.BATTLE_SETUPS:
            self.assertLessEqual(len(text), s.BATTLE_LINE_MAX)
            self.assertGreaterEqual(len(rhymes.split(",")), 3, text)
            # Соперник может быть любого пола: прошедшее время его бы выдало.
            self.assertIsNone(re.search(r"\b[Тт]ы \w+(ал|ил|ел|ала|ила|ела)\b", text), text)

    # ---------- внешность ----------

    def test_look_lists_match_client(self):
        source = Path(s.PUBLIC_DIR, "looks.js").read_text(encoding="utf-8")
        found = {}
        for block in source.split("{ key: ")[1:]:
            key = re.match(r"'(\w+)'", block).group(1)
            options = re.search(r"options: \[(.*?)\]", block, re.S).group(1)
            found[key] = len(re.findall(r"'[^']*'", options))
            swatches = re.search(r"swatches: \[(.*?)\]", block, re.S)
            if swatches:
                self.assertEqual(len(re.findall(r"'#\w{6}'", swatches.group(1))), found[key], key)
        self.assertEqual(found, s.LOOK_SPEC)

    def test_look_validation_and_phases(self):
        room, pids = self.room()
        self.ok(room, pids[1], "set_look", look={"hat": 15, "junk": "x"})
        seen = {p["id"]: p["look"] for p in s.build_view(room, pids[0])["players"]}
        self.assertEqual(seen[pids[1]]["hat"], 15)
        self.assertEqual(set(seen[pids[1]]), set(s.LOOK_SPEC))
        for bad in ({"hat": 16}, {"hat": -1}, {"hat": True}, {"hat": 1.5}, {"hat": "1"}, None, []):
            self.fails(room, pids[1], "set_look", look=bad)
        self.assertEqual(room.players[pids[1]]["look"]["hat"], 15)
        self.ok(room, pids[0], "start_game")
        self.fails(room, pids[1], "set_look", look={"hat": 1})

    # ---------- выбор игры ----------

    def test_set_game_rules(self):
        room, pids = self.room()
        self.fails(room, pids[1], "set_game", game="battle")
        for bad in ("poker", None, [], {}):
            self.fails(room, pids[0], "set_game", game=bad)
        self.ok(room, pids[0], "set_game", game="double")
        self.fails(room, pids[0], "set_packs", packs=["marvel"])
        self.ok(room, pids[0], "set_packs", packs=["anime", "soviet"])
        self.assertEqual(room.double_packs, ["soviet", "anime"])
        self.assertEqual(len(room.packs), len(s.PACKS))
        self.ok(room, pids[0], "start_game")
        self.fails(room, pids[0], "set_game", game="spy")

    # ---------- «Двойник» ----------

    def start_double(self, count=4):
        room, pids = self.room(count, "double")
        self.ok(room, pids[0], "start_game")
        return room, pids

    def test_double_does_not_leak(self):
        room, pids = self.start_double()
        word, other = room.secret["word"], room.secret["double_word"]
        self.assertNotEqual(word, other)
        shapes = set()

        def check():
            for pid in pids:
                view = s.build_view(room, pid)
                mine, alien = (other, word) if pid == room.spy_id else (word, other)
                self.assertEqual(view["role"]["word"], mine)
                shapes.add(tuple(sorted(view["role"])))
                dump = json.dumps(view, ensure_ascii=False)
                self.assertNotIn(json.dumps(alien, ensure_ascii=False), dump)
                self.assertNotIn("isSpy", dump)
                self.assertNotIn("result", view)

        check()
        for pid in pids:
            self.ok(room, pid, "ready")
        self.assertEqual(room.phase, "discuss")
        check()
        self.ok(room, pids[0], "end_discussion")
        check()
        self.assertEqual(len(shapes), 1, "Набор полей не должен выдавать двойника")

    def finish_double(self, catch):
        room, pids = self.start_double()
        for pid in pids:
            self.ok(room, pid, "ready")
        self.ok(room, pids[0], "end_discussion")
        double = room.spy_id
        innocent = next(p for p in pids if p != double)
        target = double if catch else innocent
        for pid in pids:
            self.ok(room, pid, "vote", target=target if pid != target else next(p for p in pids if p != pid))
        return room, pids, double

    def test_double_caught(self):
        room, pids, double = self.finish_double(True)
        self.assertEqual(room.phase, "result", "Последнего шанса у двойника нет")
        self.assertEqual(room.players[double]["score"], 0)
        self.assertTrue(all(room.players[p]["score"] == 1 for p in pids if p != double))
        result = s.build_view(room, pids[1])["result"]
        self.assertEqual({result["word"], result["doubleWord"]}, {room.secret["word"], room.secret["double_word"]})
        self.assertEqual(result["spyId"], double)

    def test_double_escapes_and_next_round(self):
        room, pids, double = self.finish_double(False)
        self.assertEqual(room.players[double]["score"], 2)
        old = room.secret
        self.ok(room, pids[0], "next_round")
        self.assertEqual((room.phase, room.round), ("roles", 2))
        self.assertNotEqual(old["word"], room.secret["word"])

    # ---------- «Батл» ----------

    def start_battle(self, count=3):
        room, pids = self.room(count, "battle")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "battle_write")
        return room, pids

    def skip_performances(self, room):
        while room.phase == "battle_perform":
            s.on_performance_end(room)

    def test_battle_pairs_and_setups(self):
        for count, per_player in ((3, 2), (6, 2), (7, 1), (12, 1)):
            room, pids = self.start_battle(count)
            verses = room.battle["verses"]
            self.assertEqual({v["rival_id"] for v in verses.values()}, set(pids))
            self.assertTrue(all(v["rival_id"] != pid for pid, v in verses.items()))
            texts = [text for v in verses.values() for text, _ in v["setups"]]
            self.assertEqual(len(texts), count * per_player)
            self.assertEqual(len(set(texts)), len(texts))
            self.clean()

    def test_battle_full_round(self):
        room, pids = self.start_battle()
        for i, pid in enumerate(pids):
            self.ok(room, pid, "battle_write", lines=[f"  секрет {i}\n а ", f"секрет {i} б"], done=False)
        for i, pid in enumerate(pids):
            dump = json.dumps(s.build_view(room, pid), ensure_ascii=False)
            self.assertIn(f"секрет {i} а", dump)
            self.assertFalse([j for j in range(3) if j != i and f"секрет {j}" in dump], "Чужой черновик виден")
        self.fails(room, pids[0], "chat_send", text="подсказка")
        for pid in pids:
            self.assertEqual(room.phase, "battle_write")
            self.ok(room, pid, "battle_write", lines=room.battle["verses"][pid]["lines"], done=True)

        self.assertEqual(room.phase, "battle_perform")
        view = s.build_view(room, pids[0])["battle"]
        self.assertEqual(len(view["text"]), 4)
        self.assertEqual([line["own"] for line in view["text"]], [False, True, False, True])
        self.assertEqual(len(view["cues"]), 6)
        self.assertEqual(view["cues"], sorted(view["cues"]))
        self.assertNotIn("verses", view)
        for _ in range(9):
            self.ok(room, pids[1], "battle_cheer")
        self.assertEqual(s.build_view(room, pids[0])["battle"]["cheers"], s.BATTLE_CHEERS_PER_PLAYER)

        self.skip_performances(room)
        self.assertEqual(room.phase, "battle_vote")
        self.ok(room, pids[0], "chat_send", text="ну и рифмы")
        a, b, c = pids
        self.fails(room, a, "battle_vote", target=a)
        for bad in ("нет такого", None, []):
            self.fails(room, a, "battle_vote", target=bad)
        self.ok(room, a, "battle_vote", target=b)
        self.ok(room, a, "battle_vote", target=c)
        self.ok(room, b, "battle_vote", target=c)
        self.ok(room, c, "battle_vote", target=a)
        self.assertEqual(room.phase, "result")
        self.assertEqual([room.players[p]["score"] for p in pids], [1, 0, 2])
        result = s.build_view(room, a)
        self.assertEqual(result["battle"]["winnerIds"], [c])
        self.assertNotIn("result", result)

        self.ok(room, a, "next_round")
        self.assertEqual(room.phase, "battle_write")
        self.assertEqual(room.players[c]["score"], 2)

    def test_battle_write_validation(self):
        room, pids = self.start_battle()
        for bad in (None, "текст", ["одна"], ["а", 5], ["а" * 81, ""]):
            self.fails(room, pids[0], "battle_write", lines=bad)
        self.fails(room, pids[0], "battle_write", lines=[" ", ""], done=True)
        self.ok(room, pids[0], "battle_write", lines=["а", ""], done=True)
        self.ok(room, pids[0], "battle_write", lines=["а", "б"], done=False)
        self.assertEqual(room.battle["done"], set())

    def test_battle_timeout_keeps_drafts(self):
        room, pids = self.start_battle()
        self.ok(room, pids[1], "battle_write", lines=["", "успел одну"], done=False)
        s.on_battle_write_timeout(room)
        self.assertEqual(room.battle["order"], [pids[1]])
        self.assertEqual(len(s.build_view(room, pids[0])["battle"]["text"]), 2)
        self.skip_performances(room)
        # Автору единственного куплета голосовать не за кого, ждать его не нужно.
        self.ok(room, pids[0], "battle_vote", target=pids[1])
        self.assertEqual(room.phase, "battle_vote")
        self.ok(room, pids[2], "battle_vote", target=pids[1])
        self.assertEqual(room.phase, "result")

    def test_battle_silence(self):
        room, pids = self.start_battle()
        s.on_battle_write_timeout(room)
        self.assertEqual(room.phase, "result")
        self.assertEqual(s.build_view(room, pids[0])["battle"]["verses"], [])
        self.ok(room, pids[0], "to_lobby")
        self.assertIsNone(room.battle)
        self.ok(room, pids[0], "set_game", game="spy")
        self.ok(room, pids[0], "start_game")
        self.assertEqual(room.phase, "roles")

    def test_battle_disconnects(self):
        room, pids = self.start_battle()
        for pid in pids[:2]:
            self.ok(room, pid, "battle_write", lines=["раз", "два"], done=True)
        room.clients.pop(pids[2])
        s.handle_player_offline_locked(room, pids[2])
        self.assertEqual(room.phase, "battle_perform")
        self.skip_performances(room)
        self.ok(room, pids[0], "battle_vote", target=pids[1])
        room.clients.pop(pids[1])
        s.handle_player_offline_locked(room, pids[1])
        self.assertEqual(room.phase, "result")

    def test_battle_leaver_after_result(self):
        room, pids = self.start_battle()
        for pid in pids:
            self.ok(room, pid, "battle_write", lines=["раз", "два"], done=True)
        self.skip_performances(room)
        s.on_battle_vote_timeout(room)
        self.ok(room, pids[2], "leave")
        ids = {v["playerId"] for v in s.build_view(room, pids[0])["battle"]["verses"]}
        self.assertEqual(ids, set(pids[:2]))


if __name__ == "__main__":
    unittest.main()
