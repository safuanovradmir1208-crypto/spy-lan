#!/usr/bin/env python3
"""«Подъезд» — игры для компании с телефонов: «Шпион», «Двойник», «Батл».

Запуск:
    python3 server.py            # порт 8080 (если занят — попробует следующие)
    python3 server.py --port 9000

Телефоны в той же Wi-Fi сети открывают адрес, который напечатает сервер.
Сторонние зависимости не нужны — только стандартная библиотека Python 3.8+.
"""

import argparse
import json
import os
import queue
import random
import re
import secrets
import socket
import sys
import threading
import time
import traceback
from collections import Counter
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from content import (  # noqa: E402
    BATTLE_SETUPS,
    BLITZ_QUESTIONS,
    DOUBLE_PACKS,
    EXPLAIN_PACKS,
    FANTA_TASKS,
    LETTERS_WORDS,
    QUIZ_QUESTIONS,
    RIDDLES,
    WHO_PROMPTS,
)

# ============================================================
#  КОНТЕНТ: ТЕМЫ И СЛОВА
# ============================================================

PACKS = [
    {
        "id": "tiktok",
        "title": "Мемы из ТикТока",
        "emoji": "📱",
        "description": "Скибиди, брейнрот и свежие тренды",
        "words": [
            "Скибиди туалет",
            "Тралалеро Тралала",
            "Бомбардиро Крокодило",
            "Тунг-тунг-тунг Саур",
            "Лирили Ларила",
            "Капучино Ассасино",
            "Балерина Капучино",
            "Чипи чипи чапа чапа",
            "Брр Брр Патапим",
            "Сигма бой",
            "Чилл Гай",
            "6-7",
            "АУФ",
            "Мьюинг",
            "Ризз",
            "Скуф",
            "Квадробер",
            "Гигачад",
            "Огайо",
            "Итальянский брейнрот",
            "Советский брейнрот",
            "Хомяк-кликер",
            "Балди",
            "Салам алейкум",
            "Куриный жокей",
            "Теория аэропорта",
            "Стать китайцем",
            "2026 — новые 2016",
            "Увядшая роза",
            "Мужчина или медведь",
        ],
    },
    {
        "id": "marvel",
        "title": "Марвел",
        "emoji": "🦸",
        "description": "Герои и злодеи Marvel",
        "words": [
            "Человек-паук",
            "Железный человек",
            "Капитан Америка",
            "Тор",
            "Халк",
            "Чёрная вдова",
            "Соколиный глаз",
            "Ник Фьюри",
            "Доктор Стрэндж",
            "Чёрная Пантера",
            "Шури",
            "Алая Ведьма",
            "Вижн",
            "Зимний солдат",
            "Локи",
            "Танос",
            "Грут",
            "Ракета",
            "Звёздный Лорд",
            "Гамора",
            "Дракс",
            "Небула",
            "Мантис",
            "Доктор Осьминог",
            "Зелёный гоблин",
            "Веном",
            "Карнаж",
            "Магнето",
            "Профессор Икс",
            "Росомаха",
            "Дэдпул",
            "Капитан Марвел",
            "Мисс Марвел",
            "Один",
            "Хела",
            "Киллмонгер",
            "Красный Череп",
            "Майлз Моралес",
            "Гвен-паук",
            "Шан-Чи",
            "Доктор Дум",
            "Галактус",
            "Серебряный Сёрфер",
            "Призрачный гонщик",
            "Блэйд",
            "Человек-муравей",
            "Оса",
            "Лунный рыцарь",
            "Агата",
        ],
    },
    {
        "id": "pop",
        "title": "Поп-культура",
        "emoji": "🎬",
        "description": "Кино, сериалы, игры и мультфильмы",
        "words": [
            "Гарри Поттер",
            "Гермиона Грейнджер",
            "Волан-де-Морт",
            "Альбус Дамблдор",
            "Шрек",
            "Кот в сапогах",
            "Барби",
            "Кен",
            "Уэнсдэй Аддамс",
            "Джокер",
            "Бэтмен",
            "Супермен",
            "Чудо-женщина",
            "Харли Квинн",
            "Губка Боб",
            "Патрик Стар",
            "Гомер Симпсон",
            "Барт Симпсон",
            "Питер Гриффин",
            "Стьюи Гриффин",
            "Рик Санчез",
            "Морти Смит",
            "Билл Шифр",
            "Диппер Пайнс",
            "Стив из Minecraft",
            "Крипер",
            "Херобрин",
            "Эндермен",
            "Амонг Ас",
            "Джон Уик",
            "Терминатор",
            "Рокки",
            "Джек Воробей",
            "Форрест Гамп",
            "Геральт из Ривии",
            "Паймон",
            "Кратос",
            "Лара Крофт",
            "Соник",
            "Пикачу",
            "Марио",
            "Луиджи",
            "Боузер",
            "Йоши",
            "Дарт Вейдер",
            "Грогу",
            "Голлум",
            "Гэндальф",
            "Шелдон Купер",
            "Мистер Бист",
        ],
    },
    {
        "id": "russian",
        "title": "Русские хиты",
        "emoji": "🎭",
        "description": "Любимые фильмы, мультики и сериалы",
        "words": [
            "Ирония судьбы",
            "Иван Васильевич меняет профессию",
            "Бриллиантовая рука",
            "Джентльмены удачи",
            "Кавказская пленница",
            "Операция «Ы»",
            "Служебный роман",
            "Любовь и голуби",
            "Белое солнце пустыни",
            "Место встречи изменить нельзя",
            "Семнадцать мгновений весны",
            "Ну, погоди!",
            "Винни-Пух",
            "Карлсон",
            "Буратино",
            "Кот Матроскин",
            "Чебурашка",
            "Крокодил Гена",
            "Старуха Шапокляк",
            "Маша и Медведь",
            "Смешарики",
            "Фиксики",
            "Три богатыря",
            "Папины дочки",
            "Моя прекрасная няня",
            "Универ",
            "Реальные пацаны",
            "Кухня",
            "Мажор",
            "Полицейский с Рублёвки",
            "Физрук",
            "Ералаш",
            "Гостья из будущего",
            "Приключения Электроника",
            "Бригада",
            "Брат",
            "Жмурки",
            "Карнавальная ночь",
            "Чародеи",
            "Морозко",
            "Формула любви",
            "Собачье сердце",
            "Мастер и Маргарита",
            "Двенадцать стульев",
            "Ёлки",
            "Это фиаско, братан",
            "Давай, до свидания",
        ],
    },
]

PACKS_BY_ID = {pack["id"]: pack for pack in PACKS}
PACKS_META = [
    {
        "id": pack["id"],
        "title": pack["title"],
        "emoji": pack["emoji"],
        "description": pack["description"],
        "count": len(pack["words"]),
    }
    for pack in PACKS
]

DOUBLE_PACKS_BY_ID = {pack["id"]: pack for pack in DOUBLE_PACKS}
DOUBLE_PACKS_META = [
    {
        "id": pack["id"],
        "title": pack["title"],
        "description": pack["description"],
        "count": len(pack["pairs"]),
    }
    for pack in DOUBLE_PACKS
]

EXPLAIN_PACKS_BY_ID = {pack["id"]: pack for pack in EXPLAIN_PACKS}
EXPLAIN_PACKS_META = [
    {
        "id": pack["id"],
        "title": pack["title"],
        "description": pack["description"],
        "count": len(pack["words"]),
    }
    for pack in EXPLAIN_PACKS
]

# ============================================================
#  КОНСТАНТЫ И СОСТОЯНИЕ
# ============================================================

ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # без I и O — чтобы не путать
ROOM_CODE_LEN = 4
MIN_PLAYERS = 3
MAX_PLAYERS = 12
NAME_MAX = 16
DISCUSS_OPTIONS = (120, 180, 300)
SPY_GUESS_SECONDS = 30
HEARTBEAT_SECONDS = 5
ROOM_IDLE_SECONDS = 30 * 60
ROOM_MAX_AGE_SECONDS = 6 * 3600
CHAT_MAX_LEN = 300
CHAT_HISTORY_LIMIT = 150
CHAT_VIEW_LIMIT = 60
CHAT_PHASES = (
    "lobby", "discuss", "voting", "battle_vote", "crocodile",
    "letters", "letters_reveal", "blitz", "blitz_reveal", "riddle", "result",
)

GAMES = (
    "spy", "double", "battle", "crocodile", "quiz", "letters",
    "who", "blitz", "riddle", "fanta",
)

BATTLE_LINE_MAX = 80
BATTLE_BEAT_MS = 682  # 88 ударов в минуту
BATTLE_VOTE_SECONDS = 60
BATTLE_CHEERS_PER_PLAYER = 5

CROCODILE_SECONDS = 90
CROCODILE_GUESS_POINTS = 2
CROCODILE_EXPLAINER_POINTS = 1

QUIZ_ROUND_QUESTIONS = 5
QUIZ_QUESTION_SECONDS = 20
QUIZ_REVEAL_SECONDS = 4.5
QUIZ_BASE_POINTS = 10
QUIZ_SPEED_BONUS = 5

LETTERS_ROUND_WORDS = 5
LETTERS_WORD_SECONDS = 35
LETTERS_REVEAL_SECONDS = 2.5
LETTERS_POINTS = 2

WHO_ROUND_PROMPTS = 5
WHO_VOTE_SECONDS = 20
WHO_REVEAL_SECONDS = 4.5

BLITZ_ROUND_QUESTIONS = 5
BLITZ_QUESTION_SECONDS = 30
BLITZ_REVEAL_SECONDS = 3
BLITZ_POINTS = 2

FANTA_ROUND_TASKS = 6
FANTA_SECONDS = 60
FANTA_REVEAL_SECONDS = 2.5

# Сколько вариантов у каждой части персонажа. Списки самих вариантов лежат в public/looks.js,
# тест сверяет их длину с этими числами.
LOOK_SPEC = {
    "body": 3, "age": 3, "size": 4, "skin": 9, "hair": 12, "hairColor": 10,
    "eyes": 7, "mouth": 8, "hat": 16, "glasses": 7, "top": 16, "color": 10,
    "hand": 9, "voice": 4,
}

ROOMS = {}
ROOMS_LOCK = threading.RLock()

LAN_IPS = []
SERVER_PORT = int(os.environ.get("PORT", "8080"))
PUBLIC_URL_ENV = os.environ.get("PUBLIC_URL", "").strip()


class ActionError(Exception):
    """Ошибка действия, которую можно показать игроку."""


def now_ms():
    return int(time.time() * 1000)


def is_usable_lan_ip(ip):
    if not ip or ip.startswith("127.") or ip.startswith("169.254."):
        return False
    parts = ip.split(".")
    if len(parts) != 4:
        return False
    try:
        first, second = int(parts[0]), int(parts[1])
    except ValueError:
        return False
    # 198.18.0.0/15 — тестовый диапазон, его часто занимают VPN/прокси (Clash TUN и т.п.)
    if first == 198 and second in (18, 19):
        return False
    return True


def detect_lan_ips():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if is_usable_lan_ip(ip) and ip not in ips:
                ips.append(ip)
        finally:
            s.close()
    except OSError:
        pass

    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if is_usable_lan_ip(ip) and ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    return ips


def public_lan_url():
    if PUBLIC_URL_ENV:
        return PUBLIC_URL_ENV.rstrip("/")
    if LAN_IPS and SERVER_PORT:
        return f"http://{LAN_IPS[0]}:{SERVER_PORT}"
    return None


# ============================================================
#  КОМНАТА
# ============================================================


class Room:
    def __init__(self, code, host_id, host_name):
        self.code = code
        self.host_id = host_id
        self.players = {}
        self.order = []
        self.clients = {}  # player_id -> [queue.Queue]
        self.phase = "lobby"
        self.round = 0
        self.packs = [pack["id"] for pack in PACKS]
        self.game = "spy"
        self.double_packs = [pack["id"] for pack in DOUBLE_PACKS]
        self.crocodile_packs = [pack["id"] for pack in EXPLAIN_PACKS]
        self.discuss_seconds = 180
        self.battle = None
        self.crocodile = None
        self.quiz = None
        self.letters = None
        self.who = None
        self.blitz = None
        self.riddle = None
        self.fanta = None
        self.recent_riddles = []
        self.last_explainer_id = None
        self.recent_setups = []
        self.secret = None
        self.spy_id = None
        self.roles_ready = set()
        self.round_order = []
        self.phase_end_at = None
        self.votes = {}
        self.accused_id = None
        self.guess_options = []
        self.guess_choice = None
        self.guess_correct = None
        self.guess_timed_out = False
        self.outcome = None
        self.deltas = {}
        self.timer = None
        self.timer_seq = 0
        self.last_spy_id = None
        self.recent_words = []
        self.chat = []
        self.chat_seq = 0
        self.created_at = time.time()
        self.last_activity = time.time()
        self.add_player(host_id, host_name)

    def add_player(self, pid, name):
        self.players[pid] = {"id": pid, "name": name, "score": 0, "look": random_look()}
        self.order.append(pid)

    def is_online(self, pid):
        return bool(self.clients.get(pid))


def is_online(room, pid):
    return room.is_online(pid)


def online_ids(room):
    return [pid for pid in room.order if room.is_online(pid)]


def new_player_id():
    return secrets.token_urlsafe(9)


def generate_room_code_locked():
    for _ in range(1000):
        code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(ROOM_CODE_LEN))
        if code not in ROOMS:
            return code
    raise ActionError("Не удалось создать комнату. Попробуй ещё раз.")


def normalize_code(raw):
    if not isinstance(raw, str):
        return ""
    return raw.strip().upper()


def sanitize_name(raw):
    if not isinstance(raw, str):
        return None
    cleaned = "".join(ch for ch in raw if ch.isprintable())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned or len(cleaned) > NAME_MAX:
        return None
    return cleaned


def name_taken(room, name, exclude_id=None):
    needle = name.casefold()
    for pid, player in room.players.items():
        if pid == exclude_id:
            continue
        if player["name"].casefold() == needle:
            return True
    return False


# ============================================================
#  ТАЙМЕРЫ
# ============================================================


def random_look():
    return {key: random.randrange(count) for key, count in LOOK_SPEC.items()}


def cancel_room_timer_locked(room):
    room.timer_seq += 1
    if room.timer is not None:
        try:
            room.timer.cancel()
        except Exception:
            pass
        room.timer = None


def schedule_room_timer_locked(room, delay_seconds, callback):
    cancel_room_timer_locked(room)
    seq = room.timer_seq
    code = room.code

    def runner():
        with ROOMS_LOCK:
            r = ROOMS.get(code)
            if r is None or r.timer_seq != seq:
                return
            r.timer = None
            try:
                callback(r)
            except Exception:
                traceback.print_exc()

    timer = threading.Timer(delay_seconds, runner)
    timer.daemon = True
    room.timer = timer
    timer.start()


# ============================================================
#  ПРЕДСТАВЛЕНИЕ СОСТОЯНИЯ ДЛЯ КОНКРЕТНОГО ИГРОКА
# ============================================================


def secret_pack(room):
    packs = DOUBLE_PACKS_BY_ID if room.game == "double" else PACKS_BY_ID
    return packs[room.secret["pack_id"]]


def normalize_words(text):
    """Нижний регистр, ё→е, только буквы и цифры через один пробел."""
    lowered = text.lower().replace("ё", "е")
    return " ".join("".join(ch if ch.isalnum() else " " for ch in lowered).split())


def contains_word(text, word):
    needle = normalize_words(word)
    if not needle:
        return False
    return f" {needle} " in f" {normalize_words(text)} "


def scramble_word(word):
    letters = list(word.upper())
    if len(letters) < 2:
        return "".join(letters)
    original = "".join(letters)
    for _ in range(20):
        random.shuffle(letters)
        candidate = "".join(letters)
        if candidate != original:
            return candidate
    return original[::-1]


def build_battle_view(room, viewer_id):
    battle = room.battle
    verses = battle["verses"]
    data = {"order": list(battle["order"]), "endsAt": room.phase_end_at}

    if room.phase == "battle_write":
        mine = verses.get(viewer_id)
        data["doneIds"] = [pid for pid in room.order if pid in battle["done"]]
        if mine:
            data["mine"] = {
                "rivalId": mine["rival_id"],
                "setups": [{"text": text, "rhymes": rhymes} for text, rhymes in mine["setups"]],
                "lines": list(mine["lines"]),
                "done": viewer_id in battle["done"],
            }

    if room.phase == "battle_perform":
        # Чужие тексты открываются только вместе с выходом на стол.
        pid = battle["order"][battle["index"]]
        data.update({
            "index": battle["index"],
            "performerId": pid,
            "rivalId": verses[pid]["rival_id"],
            "text": verse_lines(verses[pid]),
            "cues": battle["cues"],
            "startedAt": battle["started_at"],
            "beatMs": BATTLE_BEAT_MS,
            "cheers": sum(battle["cheers"].values()),
        })

    if room.phase in ("battle_vote", "result"):
        data["verses"] = [
            {"playerId": pid, "rivalId": verses[pid]["rival_id"], "text": verse_lines(verses[pid])}
            for pid in battle["order"]
            if pid in room.players
        ]

    if room.phase == "battle_vote":
        online = battle_voters(room)
        data["myVote"] = room.votes.get(viewer_id)
        data["votedCount"] = sum(1 for pid in online if pid in room.votes)
        data["votersTotal"] = len(online)

    if room.phase == "result":
        data["votes"] = [
            {"voterId": voter, "targetId": target} for voter, target in room.votes.items()
        ]
        data["winnerIds"] = list(battle["winners"])
        data["deltas"] = {pid: d for pid, d in room.deltas.items() if pid in room.players}
    return data


def build_view(room, viewer_id):
    players = []
    for pid in room.order:
        player = room.players.get(pid)
        if not player:
            continue
        players.append(
            {
                "id": pid,
                "name": player["name"],
                "score": player["score"],
                "look": player["look"],
                "online": room.is_online(pid),
                "isHost": pid == room.host_id,
            }
        )

    view = {
        "type": "state",
        "code": room.code,
        "phase": room.phase,
        "game": room.game,
        "round": room.round,
        "hostId": room.host_id,
        "you": {"id": viewer_id, "isHost": viewer_id == room.host_id},
        "players": players,
        "serverNow": now_ms(),
        "settings": {
            "packs": list(room.packs),
            "discussSeconds": room.discuss_seconds,
        },
        "packsMeta": PACKS_META,
        "doublePacks": list(room.double_packs),
        "doublePacksMeta": DOUBLE_PACKS_META,
        "crocodilePacks": list(room.crocodile_packs),
        "crocodilePacksMeta": EXPLAIN_PACKS_META,
        "phaseEndsAt": room.phase_end_at,
        "timerSeconds": {"discuss": room.discuss_seconds, "spyGuess": SPY_GUESS_SECONDS},
    }

    phase = room.phase

    # Чат доступен в лобби, во время обсуждения/голосования и на экране результата.
    # В ролях и во время последнего шанса шпиона история не отправляется.
    if phase in CHAT_PHASES:
        view["chat"] = [dict(message) for message in room.chat[-CHAT_VIEW_LIMIT:]]

    if phase in ("roles", "discuss", "voting", "spy_guess") and room.secret:
        pack = secret_pack(room)
        if room.game == "double":
            # Никто, включая самого двойника, не должен понять по данным, у кого другое слово.
            view["role"] = {
                "word": room.secret["double_word" if viewer_id == room.spy_id else "word"],
                "packId": pack["id"],
                "packTitle": pack["title"],
            }
        elif viewer_id == room.spy_id:
            view["role"] = {
                "isSpy": True,
                "packId": pack["id"],
                "packTitle": pack["title"],
                "packEmoji": pack["emoji"],
            }
        else:
            view["role"] = {
                "isSpy": False,
                "word": room.secret["word"],
                "packId": pack["id"],
                "packTitle": pack["title"],
                "packEmoji": pack["emoji"],
            }

    if phase in ("roles", "discuss"):
        view["roundOrder"] = [pid for pid in room.round_order if pid in room.players]

    if phase == "roles":
        view["readyIds"] = [pid for pid in room.order if pid in room.roles_ready]
        view["youReady"] = viewer_id in room.roles_ready

    if phase == "voting":
        online = online_ids(room)
        view["myVote"] = room.votes.get(viewer_id)
        view["votersTotal"] = len(online)
        view["votedCount"] = sum(1 for pid in online if pid in room.votes)
        view["votedIds"] = [pid for pid in online if pid in room.votes]

    if phase == "spy_guess":
        view["accusedId"] = room.accused_id
        view["youAreSpy"] = viewer_id == room.spy_id
        if viewer_id == room.spy_id:
            view["guessOptions"] = list(room.guess_options)

    if phase == "crocodile" and room.crocodile:
        c = room.crocodile
        explainer = room.players.get(c["explainer_id"])
        pack = EXPLAIN_PACKS_BY_ID[c["pack_id"]]
        data = {
            "explainerId": c["explainer_id"],
            "explainerName": explainer["name"] if explainer else "",
            "packTitle": pack["title"],
            "packEmoji": pack.get("emoji", ""),
            "youExplain": viewer_id == c["explainer_id"],
        }
        if viewer_id == c["explainer_id"]:
            data["word"] = c["word"]
        view["crocodile"] = data

    if phase in ("quiz", "quiz_reveal") and room.quiz:
        qz = room.quiz
        question = qz["questions"][qz["index"]]
        online = online_ids(room)
        mine = qz["answers"].get(viewer_id)
        data = {
            "index": qz["index"],
            "total": len(qz["questions"]),
            "question": question["q"],
            "options": list(question["options"]),
            "answeredIds": [pid for pid in room.order if pid in qz["answers"]],
            "playersTotal": len(online),
            "youAnswered": mine is not None,
            "myChoice": mine["choice"] if mine else None,
        }
        if phase == "quiz_reveal" and qz["reveal"]:
            data["reveal"] = {
                "correct": qz["reveal"]["correct"],
                "fastestId": qz["reveal"]["fastestId"],
                "answers": [dict(a) for a in qz["reveal"]["answers"]],
            }
        view["quiz"] = data

    if phase in ("letters", "letters_reveal") and room.letters:
        ls = room.letters
        data = {"index": ls["index"], "total": len(ls["words"])}
        if phase == "letters":
            data["scrambled"] = ls["scrambles"][ls["index"]]
        if phase == "letters_reveal" and ls["reveal"]:
            data["reveal"] = {
                "word": ls["reveal"]["word"],
                "solvedBy": ls["reveal"]["solvedBy"],
            }
        view["letters"] = data

    if phase in ("who_vote", "who_reveal") and room.who:
        who = room.who
        online = online_ids(room)
        data = {
            "index": who["index"],
            "total": len(who["prompts"]),
            "prompt": who["prompts"][who["index"]],
            "myVote": who["votes"].get(viewer_id),
            "votedCount": sum(1 for pid in online if pid in who["votes"]),
            "votersTotal": len(online),
        }
        if phase == "who_reveal" and who["reveal"]:
            data["reveal"] = {
                "rows": [dict(row) for row in who["reveal"]["rows"]],
                "counts": dict(who["reveal"]["counts"]),
                "top": list(who["reveal"]["top"]),
                "deltas": dict(who["reveal"]["deltas"]),
            }
        view["who"] = data

    if phase in ("blitz", "blitz_reveal") and room.blitz:
        question = room.blitz["questions"][room.blitz["index"]]
        data = {
            "index": room.blitz["index"],
            "total": len(room.blitz["questions"]),
            "question": question["q"],
        }
        if phase == "blitz_reveal" and room.blitz["reveal"]:
            data["reveal"] = {
                "answers": list(room.blitz["reveal"]["answers"]),
                "winnerId": room.blitz["reveal"]["winnerId"],
                "points": room.blitz["reveal"]["points"],
            }
        view["blitz"] = data

    if phase in ("riddle", "result") and room.riddle and phase == "riddle":
        data = {"question": room.riddle["q"]}
        if viewer_id == room.host_id:
            data["answer"] = room.riddle["a"]
        view["riddle"] = data

    if phase in ("fanta", "fanta_reveal") and room.fanta:
        fanta = room.fanta
        data = {
            "index": fanta["index"],
            "total": len(fanta["tasks"]),
            "task": fanta["tasks"][fanta["index"]],
            "playerId": fanta["playerId"],
            "youAct": viewer_id == fanta["playerId"],
        }
        if phase == "fanta_reveal" and fanta["reveal"]:
            data["reveal"] = dict(fanta["reveal"])
        view["fanta"] = data

    if room.battle:
        view["battle"] = build_battle_view(room, viewer_id)

    if phase == "result" and room.who is not None:
        view["result"] = {
            "game": "who",
            "outcome": room.outcome,
            "promptsCount": len(room.who["prompts"]),
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }
    elif phase == "result" and room.blitz is not None:
        view["result"] = {
            "game": "blitz",
            "outcome": room.outcome,
            "results": [
                {"q": item["q"], "answers": list(item["answers"]), "winnerId": item["winnerId"]}
                for item in room.blitz["results"]
            ],
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }
    elif phase == "result" and room.riddle is not None:
        view["result"] = {
            "game": "riddle",
            "outcome": room.outcome,
            "question": room.riddle["q"],
            "answer": room.riddle["a"],
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }
    elif phase == "result" and room.fanta is not None:
        view["result"] = {
            "game": "fanta",
            "outcome": room.outcome,
            "results": [dict(item) for item in room.fanta["results"]],
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }
    elif phase == "result" and room.crocodile is not None:
        c = room.crocodile
        pack = EXPLAIN_PACKS_BY_ID[c["pack_id"]]
        view["result"] = {
            "game": "crocodile",
            "outcome": room.outcome,
            "word": c["word"],
            "explainerId": c["explainer_id"],
            "guesserId": c["guesser_id"],
            "packTitle": pack["title"],
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }
    elif phase == "result" and room.quiz is not None:
        qz = room.quiz
        view["result"] = {
            "game": "quiz",
            "outcome": room.outcome,
            "questionsCount": len(qz["questions"]),
            "correctCounts": {
                pid: count for pid, count in qz["correct_counts"].items() if pid in room.players
            },
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }
    elif phase == "result" and room.letters is not None:
        ls = room.letters
        view["result"] = {
            "game": "letters",
            "outcome": room.outcome,
            "results": [
                {"word": item["word"], "solvedBy": item["solvedBy"]}
                for item in ls["results"]
            ],
            "deltas": {
                pid: delta for pid, delta in room.deltas.items() if pid in room.players
            },
        }

    if phase == "result" and room.secret:
        pack = secret_pack(room)
        view["result"] = {
            "outcome": room.outcome,
            "spyId": room.spy_id,
            "word": room.secret["word"],
            "doubleWord": room.secret.get("double_word"),
            "packId": pack["id"],
            "packTitle": pack["title"],
            "packEmoji": pack.get("emoji", ""),
            "votes": [
                {"voterId": voter, "targetId": target}
                for voter, target in room.votes.items()
                if voter in room.players
            ],
            "accusedId": room.accused_id,
            "guessChoice": room.guess_choice,
            "guessCorrect": room.guess_correct,
            "guessTimedOut": room.guess_timed_out,
            "deltas": {
                pid: delta
                for pid, delta in room.deltas.items()
                if pid in room.players
            },
        }

    return view


def send_event_to(room, pid, payload):
    for q in room.clients.get(pid, []):
        q.put(payload)


def broadcast_locked(room):
    for pid in list(room.clients.keys()):
        queues = room.clients.get(pid)
        if not queues:
            continue
        # Игрок мог быть исключён, пока его соединение ещё не закрылось.
        if pid not in room.players:
            continue
        payload = build_view(room, pid)
        for q in queues:
            q.put(payload)


# ============================================================
#  ИГРОВАЯ ЛОГИКА (вызывать под ROOMS_LOCK)
# ============================================================


def pick_pair_locked(room):
    items = [
        (pack["id"], pair)
        for pack in DOUBLE_PACKS
        if pack["id"] in room.double_packs
        for pair in pack["pairs"]
    ]
    recent = set(room.recent_words)
    pool = [item for item in items if item[1][0] not in recent and item[1][1] not in recent] or items
    pack_id, pair = random.choice(pool)
    word, double_word = random.sample(pair, 2)
    room.secret = {"word": word, "double_word": double_word, "pack_id": pack_id}
    room.recent_words = (room.recent_words + [word, double_word])[-120:]


def pick_secret_locked(room):
    if room.game == "double":
        pick_pair_locked(room)
        return
    items = []
    for pack in PACKS:
        if pack["id"] in room.packs:
            for word in pack["words"]:
                items.append((pack["id"], word))
    if not items:
        raise ActionError("Не выбрано ни одной темы для игры.")

    recent = set(room.recent_words)
    pool = [item for item in items if item[1] not in recent]
    if not pool:
        room.recent_words = []
        pool = items
    pack_id, word = random.choice(pool)
    room.secret = {"word": word, "pack_id": pack_id}
    room.recent_words.append(word)
    if len(room.recent_words) > 30:
        room.recent_words = room.recent_words[-30:]


def start_round_locked(room):
    cancel_room_timer_locked(room)
    room.round += 1
    room.chat = []
    room.outcome = None
    room.deltas = {}
    room.votes = {}
    room.phase_end_at = None
    room.battle = None
    room.crocodile = None
    room.quiz = None
    room.letters = None
    room.who = None
    room.blitz = None
    room.riddle = None
    room.fanta = None
    room.secret = None
    room.spy_id = None
    if room.game == "battle":
        start_battle_locked(room)
        return
    if room.game == "crocodile":
        start_crocodile_locked(room)
        return
    if room.game == "quiz":
        start_quiz_locked(room)
        return
    if room.game == "letters":
        start_letters_locked(room)
        return
    if room.game == "who":
        start_who_locked(room)
        return
    if room.game == "blitz":
        start_blitz_locked(room)
        return
    if room.game == "riddle":
        start_riddle_locked(room)
        return
    if room.game == "fanta":
        start_fanta_locked(room)
        return
    pick_secret_locked(room)

    candidates = list(room.order)
    if len(candidates) > 1 and room.last_spy_id in candidates:
        candidates = [pid for pid in candidates if pid != room.last_spy_id]
    room.spy_id = random.choice(candidates)
    room.last_spy_id = room.spy_id

    order = list(room.order)
    shift = random.randrange(len(order))
    room.round_order = order[shift:] + order[:shift]

    room.roles_ready = set()
    room.votes = {}
    room.accused_id = None
    room.guess_options = []
    room.guess_choice = None
    room.guess_correct = None
    room.guess_timed_out = False
    room.outcome = None
    room.deltas = {}
    room.phase = "roles"
    room.phase_end_at = None
    room.chat = []


def maybe_start_discussion_locked(room):
    if room.phase != "roles":
        return False
    online = online_ids(room)
    if len(online) < 2:
        return False
    if not all(pid in room.roles_ready for pid in online):
        return False
    room.phase = "discuss"
    room.phase_end_at = now_ms() + room.discuss_seconds * 1000
    schedule_room_timer_locked(room, room.discuss_seconds, on_discussion_timeout)
    return True


def transition_to_voting_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "voting"
    room.phase_end_at = None
    room.votes = {}


def finalize_votes_locked(room):
    counts = Counter(room.votes.values())
    if not counts:
        room.accused_id = None
        finish_round_locked(room, "spy_win_escape")
        return

    max_votes = max(counts.values())
    top = [pid for pid, count in counts.items() if count == max_votes]
    accused = top[0] if len(top) == 1 else None
    room.accused_id = accused

    if accused == room.spy_id and room.game == "double":
        finish_round_locked(room, "locals_win")
    elif accused == room.spy_id:
        pack = PACKS_BY_ID[room.secret["pack_id"]]
        decoys = [word for word in pack["words"] if word != room.secret["word"]]
        random.shuffle(decoys)
        options = [room.secret["word"]] + decoys[:3]
        random.shuffle(options)
        room.guess_options = options
        room.phase = "spy_guess"
        room.phase_end_at = now_ms() + SPY_GUESS_SECONDS * 1000
        schedule_room_timer_locked(room, SPY_GUESS_SECONDS, on_guess_timeout)
    else:
        finish_round_locked(room, "spy_win_escape")


def maybe_finalize_votes_locked(room):
    if room.phase != "voting":
        return False
    online = online_ids(room)
    if not online:
        return False
    if not all(pid in room.votes for pid in online):
        return False
    finalize_votes_locked(room)
    return True


def finish_round_locked(room, outcome):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = outcome
    deltas = {pid: 0 for pid in room.order}

    if outcome == "locals_win":
        for pid in room.order:
            if pid != room.spy_id:
                deltas[pid] += 1
                room.players[pid]["score"] += 1
    else:
        deltas[room.spy_id] += 2
        room.players[room.spy_id]["score"] += 2

    room.deltas = deltas


# ---------- «Батл» ----------


def verse_lines(verse):
    """Готовые и свои строчки по порядку. Пустую свою строчку пропускаем вместе с заготовкой."""
    result = []
    for (setup, _), line in zip(verse["setups"], verse["lines"]):
        if line:
            result.append({"text": setup, "own": False})
            result.append({"text": line, "own": True})
    return result


def battle_cues(lines):
    """Когда вступает каждая строчка, в мс от начала. Последнее число — конец выступления."""
    beat = BATTLE_BEAT_MS
    cues = [4 * beat]
    for line in lines:
        beats = max(4, -(-(len(line["text"]) * 70 + 350) // beat))
        cues.append(cues[-1] + int(beats + beats % 2) * beat)
    cues.append(cues[-1] + 4 * beat)
    return cues


def start_battle_locked(room):
    ring = list(room.order)
    random.shuffle(ring)
    # В большой компании по одному двустишию, иначе выступления затянутся.
    per_player = 2 if len(ring) <= 6 else 1
    need = per_player * len(ring)
    fresh = [item for item in BATTLE_SETUPS if item[0] not in room.recent_setups]
    if len(fresh) < need:
        room.recent_setups = []
        fresh = list(BATTLE_SETUPS)
    setups = random.sample(fresh, need)
    room.recent_setups += [item[0] for item in setups]

    verses = {}
    for i, pid in enumerate(ring):
        verses[pid] = {
            "rival_id": ring[(i + 1) % len(ring)],
            "setups": setups[i * per_player:(i + 1) * per_player],
            "lines": [""] * per_player,
        }
    room.secret = None
    room.spy_id = None
    room.votes = {}
    room.deltas = {}
    room.outcome = None
    room.chat = []
    room.battle = {
        "verses": verses, "order": ring, "done": set(), "index": 0,
        "cues": [], "started_at": None, "cheers": {}, "winners": [],
    }
    seconds = 100 if per_player == 2 else 70
    room.phase = "battle_write"
    room.phase_end_at = now_ms() + seconds * 1000
    schedule_room_timer_locked(room, seconds, on_battle_write_timeout)


def maybe_finish_writing_locked(room):
    if room.phase != "battle_write":
        return False
    online = online_ids(room)
    if not online or not all(pid in room.battle["done"] for pid in online):
        return False
    begin_performances_locked(room)
    return True


def begin_performances_locked(room):
    battle = room.battle
    battle["order"] = [
        pid for pid in battle["order"] if pid in room.players and verse_lines(battle["verses"][pid])
    ]
    if not battle["order"]:
        finish_battle_locked(room)
        return
    perform_locked(room, 0)


def perform_locked(room, index):
    battle = room.battle
    battle["index"] = index
    battle["cheers"] = {}
    battle["cues"] = battle_cues(verse_lines(battle["verses"][battle["order"][index]]))
    battle["started_at"] = now_ms()
    total = battle["cues"][-1]
    room.phase = "battle_perform"
    room.phase_end_at = battle["started_at"] + total
    schedule_room_timer_locked(room, total / 1000, on_performance_end)


def battle_voters(room):
    """Кто вообще может проголосовать: в сети и есть чужой куплет."""
    return [pid for pid in online_ids(room) if any(other != pid for other in room.battle["order"])]


def next_performance_locked(room):
    if room.battle["index"] + 1 < len(room.battle["order"]):
        perform_locked(room, room.battle["index"] + 1)
        return
    room.phase = "battle_vote"
    room.votes = {}
    room.phase_end_at = now_ms() + BATTLE_VOTE_SECONDS * 1000
    schedule_room_timer_locked(room, BATTLE_VOTE_SECONDS, on_battle_vote_timeout)


def maybe_finish_battle_locked(room):
    if room.phase != "battle_vote":
        return False
    voters = battle_voters(room)
    if not voters or not all(pid in room.votes for pid in voters):
        return False
    finish_battle_locked(room)
    return True


def finish_battle_locked(room):
    cancel_room_timer_locked(room)
    counts = Counter(room.votes.values())
    best = max(counts.values(), default=0)
    room.battle["winners"] = [pid for pid in room.battle["order"] if best and counts[pid] == best]
    room.deltas = {pid: counts[pid] for pid in room.order}
    for pid, delta in room.deltas.items():
        room.players[pid]["score"] += delta
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "battle"


def on_battle_write_timeout(room):
    if room.phase == "battle_write":
        begin_performances_locked(room)
        broadcast_locked(room)


def on_performance_end(room):
    if room.phase == "battle_perform":
        next_performance_locked(room)
        broadcast_locked(room)


def on_battle_vote_timeout(room):
    if room.phase == "battle_vote":
        finish_battle_locked(room)
        broadcast_locked(room)


# ---------- «Крокодил» ----------


def pick_explain_word_locked(room):
    items = [
        (pack["id"], word)
        for pack in EXPLAIN_PACKS
        if pack["id"] in room.crocodile_packs
        for word in pack["words"]
    ]
    if not items:
        raise ActionError("Не выбрано ни одной темы для игры.")
    recent = set(room.recent_words)
    pool = [item for item in items if item[1] not in recent]
    if not pool:
        room.recent_words = []
        pool = items
    pack_id, word = random.choice(pool)
    room.recent_words.append(word)
    if len(room.recent_words) > 60:
        room.recent_words = room.recent_words[-60:]
    return pack_id, word


def start_crocodile_locked(room):
    pack_id, word = pick_explain_word_locked(room)
    candidates = list(room.order)
    if len(candidates) > 1 and room.last_explainer_id in candidates:
        candidates = [pid for pid in candidates if pid != room.last_explainer_id]
    explainer_id = random.choice(candidates)
    room.last_explainer_id = explainer_id
    room.crocodile = {
        "explainer_id": explainer_id,
        "word": word,
        "pack_id": pack_id,
        "guesser_id": None,
    }
    room.deltas = {pid: 0 for pid in room.order}
    room.phase = "crocodile"
    room.phase_end_at = now_ms() + CROCODILE_SECONDS * 1000
    schedule_room_timer_locked(room, CROCODILE_SECONDS, on_crocodile_timeout)


def finish_crocodile_locked(room, outcome):
    cancel_room_timer_locked(room)
    c = room.crocodile
    deltas = {pid: 0 for pid in room.order}
    if outcome == "crocodile_guessed":
        guesser = c["guesser_id"]
        explainer = c["explainer_id"]
        if guesser in deltas:
            deltas[guesser] += CROCODILE_GUESS_POINTS
        if explainer in deltas:
            deltas[explainer] += CROCODILE_EXPLAINER_POINTS
    for pid, delta in deltas.items():
        room.players[pid]["score"] += delta
    room.deltas = deltas
    room.outcome = outcome
    room.phase = "result"
    room.phase_end_at = None


def on_crocodile_timeout(room):
    if room.phase != "crocodile":
        return
    finish_crocodile_locked(room, "crocodile_timeout")
    broadcast_locked(room)


# ---------- «Викторина» ----------


def start_quiz_locked(room):
    count = min(QUIZ_ROUND_QUESTIONS, len(QUIZ_QUESTIONS))
    picked = random.sample(QUIZ_QUESTIONS, count)
    questions = []
    for item in picked:
        pairs = [(text, index == item["correct"]) for index, text in enumerate(item["options"])]
        random.shuffle(pairs)
        options = [text for text, _ in pairs]
        correct = next(index for index, (_, ok) in enumerate(pairs) if ok)
        questions.append({"q": item["q"], "options": options, "correct": correct})
    room.quiz = {
        "questions": questions,
        "index": 0,
        "answers": {},
        "reveal": None,
        "started_at": None,
        "correct_counts": {pid: 0 for pid in room.order},
    }
    room.deltas = {pid: 0 for pid in room.order}
    start_quiz_question_locked(room)


def start_quiz_question_locked(room):
    quiz = room.quiz
    quiz["answers"] = {}
    quiz["reveal"] = None
    quiz["started_at"] = now_ms()
    room.phase = "quiz"
    room.phase_end_at = quiz["started_at"] + QUIZ_QUESTION_SECONDS * 1000
    schedule_room_timer_locked(room, QUIZ_QUESTION_SECONDS, on_quiz_question_timeout)


def maybe_reveal_quiz_locked(room):
    if room.phase != "quiz" or not room.quiz:
        return False
    online = online_ids(room)
    if not online or not all(pid in room.quiz["answers"] for pid in online):
        return False
    quiz_reveal_locked(room)
    return True


def quiz_reveal_locked(room):
    cancel_room_timer_locked(room)
    quiz = room.quiz
    question = quiz["questions"][quiz["index"]]
    correct_index = question["correct"]
    correct_ids = [
        pid for pid in room.order
        if pid in quiz["answers"] and quiz["answers"][pid]["choice"] == correct_index
    ]
    fastest = None
    if correct_ids:
        order_index = {pid: i for i, pid in enumerate(room.order)}
        fastest = min(correct_ids, key=lambda pid: (quiz["answers"][pid]["ms"], order_index[pid]))
    rows = []
    for pid in room.order:
        ans = quiz["answers"].get(pid)
        points = 0
        if ans is not None:
            is_correct = ans["choice"] == correct_index
            if is_correct:
                points += QUIZ_BASE_POINTS
                quiz["correct_counts"][pid] = quiz["correct_counts"].get(pid, 0) + 1
            if pid == fastest:
                points += QUIZ_SPEED_BONUS
            if points:
                room.players[pid]["score"] += points
                room.deltas[pid] = room.deltas.get(pid, 0) + points
            rows.append({
                "playerId": pid,
                "choice": ans["choice"],
                "correct": is_correct,
                "ms": ans["ms"],
                "points": points,
            })
        else:
            rows.append({
                "playerId": pid,
                "choice": None,
                "correct": False,
                "ms": None,
                "points": 0,
            })
    quiz["reveal"] = {
        "correct": correct_index,
        "fastestId": fastest,
        "answers": rows,
    }
    room.phase = "quiz_reveal"
    room.phase_end_at = now_ms() + QUIZ_REVEAL_SECONDS * 1000
    schedule_room_timer_locked(room, QUIZ_REVEAL_SECONDS, on_quiz_reveal_timeout)


def finish_quiz_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "quiz_done"


def advance_quiz_locked(room):
    if room.phase != "quiz_reveal" or not room.quiz:
        return False
    if room.quiz["index"] + 1 < len(room.quiz["questions"]):
        room.quiz["index"] += 1
        start_quiz_question_locked(room)
    else:
        finish_quiz_locked(room)
    return True


def on_quiz_question_timeout(room):
    if room.phase == "quiz" and room.quiz:
        quiz_reveal_locked(room)
        broadcast_locked(room)


def on_quiz_reveal_timeout(room):
    if room.phase == "quiz_reveal" and room.quiz:
        advance_quiz_locked(room)
        broadcast_locked(room)


# ---------- «Буквы» ----------


def start_letters_locked(room):
    count = min(LETTERS_ROUND_WORDS, len(LETTERS_WORDS))
    words = random.sample(LETTERS_WORDS, count)
    room.letters = {
        "words": words,
        "scrambles": [scramble_word(word) for word in words],
        "index": 0,
        "reveal": None,
        "results": [],
    }
    room.deltas = {pid: 0 for pid in room.order}
    start_letters_word_locked(room)


def start_letters_word_locked(room):
    room.letters["reveal"] = None
    room.phase = "letters"
    room.phase_end_at = now_ms() + LETTERS_WORD_SECONDS * 1000
    schedule_room_timer_locked(room, LETTERS_WORD_SECONDS, on_letters_timeout)


def letters_reveal_locked(room, solved_by):
    cancel_room_timer_locked(room)
    ls = room.letters
    word = ls["words"][ls["index"]]
    ls["reveal"] = {"word": word, "solvedBy": solved_by}
    ls["results"].append({"word": word, "solvedBy": solved_by})
    if solved_by is not None and solved_by in room.players:
        room.players[solved_by]["score"] += LETTERS_POINTS
        room.deltas[solved_by] = room.deltas.get(solved_by, 0) + LETTERS_POINTS
    room.phase = "letters_reveal"
    room.phase_end_at = now_ms() + LETTERS_REVEAL_SECONDS * 1000
    schedule_room_timer_locked(room, LETTERS_REVEAL_SECONDS, on_letters_reveal_timeout)


def finish_letters_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "letters_done"


def advance_letters_locked(room):
    if room.phase != "letters_reveal" or not room.letters:
        return False
    if room.letters["index"] + 1 < len(room.letters["words"]):
        room.letters["index"] += 1
        start_letters_word_locked(room)
    else:
        finish_letters_locked(room)
    return True


def on_letters_timeout(room):
    if room.phase == "letters" and room.letters:
        letters_reveal_locked(room, None)
        broadcast_locked(room)


def on_letters_reveal_timeout(room):
    if room.phase == "letters_reveal" and room.letters:
        advance_letters_locked(room)
        broadcast_locked(room)


# ---------- «Кто из нас?» ----------


def start_who_locked(room):
    count = min(WHO_ROUND_PROMPTS, len(WHO_PROMPTS))
    room.who = {
        "prompts": random.sample(WHO_PROMPTS, count),
        "index": 0,
        "votes": {},
        "reveal": None,
        "started_at": None,
    }
    room.deltas = {pid: 0 for pid in room.order}
    start_who_prompt_locked(room)


def start_who_prompt_locked(room):
    room.who["votes"] = {}
    room.who["reveal"] = None
    room.who["started_at"] = now_ms()
    room.phase = "who_vote"
    room.phase_end_at = room.who["started_at"] + WHO_VOTE_SECONDS * 1000
    schedule_room_timer_locked(room, WHO_VOTE_SECONDS, on_who_vote_timeout)


def maybe_reveal_who_locked(room):
    if room.phase != "who_vote" or not room.who:
        return False
    online = online_ids(room)
    if not online or not all(pid in room.who["votes"] for pid in online):
        return False
    who_reveal_locked(room)
    return True


def who_reveal_locked(room):
    cancel_room_timer_locked(room)
    who = room.who
    counts = Counter(who["votes"].values())
    rows = [
        {"voterId": voter, "targetId": target}
        for voter, target in who["votes"].items()
        if voter in room.players and target in room.players
    ]
    step = {pid: 0 for pid in room.order}
    for target, count in counts.items():
        if target in room.players:
            room.players[target]["score"] += count
            room.deltas[target] = room.deltas.get(target, 0) + count
            step[target] += count
    top_score = max(counts.values(), default=0)
    who["reveal"] = {
        "rows": rows,
        "counts": {pid: counts.get(pid, 0) for pid in room.order},
        "top": [pid for pid in room.order if top_score and counts.get(pid, 0) == top_score],
        "deltas": step,
    }
    room.phase = "who_reveal"
    room.phase_end_at = now_ms() + WHO_REVEAL_SECONDS * 1000
    schedule_room_timer_locked(room, WHO_REVEAL_SECONDS, on_who_reveal_timeout)


def finish_who_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "who_done"


def advance_who_locked(room):
    if room.phase != "who_reveal" or not room.who:
        return False
    if room.who["index"] + 1 < len(room.who["prompts"]):
        room.who["index"] += 1
        start_who_prompt_locked(room)
    else:
        finish_who_locked(room)
    return True


def on_who_vote_timeout(room):
    if room.phase == "who_vote" and room.who:
        who_reveal_locked(room)
        broadcast_locked(room)


def on_who_reveal_timeout(room):
    if room.phase == "who_reveal" and room.who:
        advance_who_locked(room)
        broadcast_locked(room)


# ---------- «Блиц» ----------


def start_blitz_locked(room):
    count = min(BLITZ_ROUND_QUESTIONS, len(BLITZ_QUESTIONS))
    picked = random.sample(BLITZ_QUESTIONS, count)
    room.blitz = {
        "questions": [
            {"q": item["q"], "answers": list(item["answers"])}
            for item in picked
        ],
        "index": 0,
        "reveal": None,
        "results": [],
    }
    room.deltas = {pid: 0 for pid in room.order}
    start_blitz_question_locked(room)


def start_blitz_question_locked(room):
    room.blitz["reveal"] = None
    room.phase = "blitz"
    room.phase_end_at = now_ms() + BLITZ_QUESTION_SECONDS * 1000
    schedule_room_timer_locked(room, BLITZ_QUESTION_SECONDS, on_blitz_timeout)


def blitz_reveal_locked(room, winner_id):
    cancel_room_timer_locked(room)
    blitz = room.blitz
    question = blitz["questions"][blitz["index"]]
    winner = winner_id if winner_id in room.players else None
    if winner is not None:
        room.players[winner]["score"] += BLITZ_POINTS
        room.deltas[winner] = room.deltas.get(winner, 0) + BLITZ_POINTS
    blitz["results"].append({
        "q": question["q"],
        "answers": list(question["answers"]),
        "winnerId": winner,
    })
    blitz["reveal"] = {
        "winnerId": winner,
        "answers": list(question["answers"]),
        "points": BLITZ_POINTS if winner else 0,
    }
    room.phase = "blitz_reveal"
    room.phase_end_at = now_ms() + BLITZ_REVEAL_SECONDS * 1000
    schedule_room_timer_locked(room, BLITZ_REVEAL_SECONDS, on_blitz_reveal_timeout)


def finish_blitz_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "blitz_done"


def advance_blitz_locked(room):
    if room.phase != "blitz_reveal" or not room.blitz:
        return False
    if room.blitz["index"] + 1 < len(room.blitz["questions"]):
        room.blitz["index"] += 1
        start_blitz_question_locked(room)
    else:
        finish_blitz_locked(room)
    return True


def on_blitz_timeout(room):
    if room.phase == "blitz" and room.blitz:
        blitz_reveal_locked(room, None)
        broadcast_locked(room)


def on_blitz_reveal_timeout(room):
    if room.phase == "blitz_reveal" and room.blitz:
        advance_blitz_locked(room)
        broadcast_locked(room)


# ---------- «Данетка» ----------


def start_riddle_locked(room):
    pool = [item for item in RIDDLES if item["q"] not in room.recent_riddles]
    if not pool:
        room.recent_riddles = []
        pool = list(RIDDLES)
    item = random.choice(pool)
    room.recent_riddles.append(item["q"])
    if len(room.recent_riddles) > len(RIDDLES):
        room.recent_riddles = room.recent_riddles[-len(RIDDLES):]
    room.riddle = {"q": item["q"], "a": item["a"]}
    room.deltas = {pid: 0 for pid in room.order}
    room.phase = "riddle"
    room.phase_end_at = None


def finish_riddle_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "riddle_revealed"


# ---------- «Фанты» ----------


def start_fanta_locked(room):
    count = min(FANTA_ROUND_TASKS, len(FANTA_TASKS))
    room.fanta = {
        "tasks": random.sample(FANTA_TASKS, count),
        "index": 0,
        "playerId": None,
        "reveal": None,
        "results": [],
    }
    room.deltas = {pid: 0 for pid in room.order}
    start_fanta_task_locked(room)


def start_fanta_task_locked(room):
    fanta = room.fanta
    fanta["reveal"] = None
    pool = list(room.order)
    if len(pool) > 1 and fanta.get("lastPlayerId") in pool:
        pool = [pid for pid in pool if pid != fanta["lastPlayerId"]]
    player_id = random.choice(pool)
    fanta["playerId"] = player_id
    fanta["lastPlayerId"] = player_id
    room.phase = "fanta"
    room.phase_end_at = now_ms() + FANTA_SECONDS * 1000
    schedule_room_timer_locked(room, FANTA_SECONDS, on_fanta_timeout)


def fanta_resolve_locked(room, done):
    if room.phase != "fanta" or not room.fanta:
        raise ActionError("Фант уже закрыт.")
    cancel_room_timer_locked(room)
    fanta = room.fanta
    task = fanta["tasks"][fanta["index"]]
    player_id = fanta["playerId"]
    done = bool(done)
    if done and player_id in room.players:
        room.players[player_id]["score"] += 1
        room.deltas[player_id] = room.deltas.get(player_id, 0) + 1
    result = {"task": task, "playerId": player_id, "done": done}
    fanta["reveal"] = result
    fanta["results"].append(result)
    room.phase = "fanta_reveal"
    room.phase_end_at = now_ms() + FANTA_REVEAL_SECONDS * 1000
    schedule_room_timer_locked(room, FANTA_REVEAL_SECONDS, on_fanta_reveal_timeout)


def finish_fanta_locked(room):
    cancel_room_timer_locked(room)
    room.phase = "result"
    room.phase_end_at = None
    room.outcome = "fanta_done"


def advance_fanta_locked(room):
    if room.phase != "fanta_reveal" or not room.fanta:
        return False
    if room.fanta["index"] + 1 < len(room.fanta["tasks"]):
        room.fanta["index"] += 1
        start_fanta_task_locked(room)
    else:
        finish_fanta_locked(room)
    return True


def on_fanta_timeout(room):
    if room.phase == "fanta" and room.fanta:
        fanta_resolve_locked(room, False)
        broadcast_locked(room)


def on_fanta_reveal_timeout(room):
    if room.phase == "fanta_reveal" and room.fanta:
        advance_fanta_locked(room)
        broadcast_locked(room)


def on_discussion_timeout(room):
    if room.phase != "discuss":
        return
    transition_to_voting_locked(room)
    broadcast_locked(room)


def on_guess_timeout(room):
    if room.phase != "spy_guess":
        return
    room.phase_end_at = None
    room.guess_choice = None
    room.guess_correct = False
    room.guess_timed_out = True
    finish_round_locked(room, "locals_win")
    broadcast_locked(room)


def handle_player_offline_locked(room, pid):
    """Игрок отключился: возможно, пора двигать раунд дальше."""
    if room.phase == "roles":
        maybe_start_discussion_locked(room)
    elif room.phase == "voting":
        maybe_finalize_votes_locked(room)
    elif room.phase == "battle_write":
        maybe_finish_writing_locked(room)
    elif room.phase == "battle_vote":
        maybe_finish_battle_locked(room)
    elif room.phase == "quiz":
        maybe_reveal_quiz_locked(room)
    elif room.phase == "who_vote":
        maybe_reveal_who_locked(room)


def remove_player_locked(room, pid, notify=None):
    if notify:
        send_event_to(room, pid, {"type": notify})
    room.clients.pop(pid, None)
    room.players.pop(pid, None)
    if pid in room.order:
        room.order.remove(pid)
    room.roles_ready.discard(pid)
    room.votes.pop(pid, None)
    if pid in room.round_order:
        room.round_order.remove(pid)
    room.deltas.pop(pid, None)


def cancel_and_clear_round_locked(room):
    cancel_room_timer_locked(room)
    room.secret = None
    room.battle = None
    room.crocodile = None
    room.quiz = None
    room.letters = None
    room.who = None
    room.blitz = None
    room.riddle = None
    room.fanta = None
    room.spy_id = None
    room.roles_ready = set()
    room.round_order = []
    room.phase_end_at = None
    room.votes = {}
    room.accused_id = None
    room.guess_options = []
    room.guess_choice = None
    room.guess_correct = None
    room.guess_timed_out = False
    room.outcome = None
    room.deltas = {}
    room.chat = []


def cleanup_rooms_locked():
    now = time.time()
    for code in list(ROOMS.keys()):
        room = ROOMS[code]
        has_clients = any(room.clients.values())
        idle_dead = (not has_clients) and (now - room.last_activity > ROOM_IDLE_SECONDS)
        old_dead = now - room.created_at > ROOM_MAX_AGE_SECONDS
        if idle_dead or old_dead:
            cancel_room_timer_locked(room)
            for queues in room.clients.values():
                for q in queues:
                    q.put({"type": "closed", "reason": "expired"})
            ROOMS.pop(code, None)


# ============================================================
#  ДЕЙСТВИЯ ИГРОКОВ (HTTP POST /api/action)
# ============================================================


def require_room_player_locked(payload):
    code = normalize_code(payload.get("room"))
    pid = payload.get("player")
    if not code:
        raise ActionError("Не указан код комнаты.")
    room = ROOMS.get(code)
    if room is None:
        raise ActionError("Комната не найдена — возможно, её уже закрыли или сервер перезапускали.")
    if not isinstance(pid, str) or pid not in room.players:
        raise ActionError("Тебя нет в этой комнате. Войди заново по коду.")
    room.last_activity = time.time()
    return room, pid


def require_host_locked(room, pid, message="Это действие доступно только хосту комнаты."):
    if pid != room.host_id:
        raise ActionError(message)


def action_create_locked(payload):
    name = sanitize_name(payload.get("name"))
    if not name:
        raise ActionError("Введи имя от 1 до 16 символов.")
    code = generate_room_code_locked()
    pid = new_player_id()
    room = Room(code, pid, name)
    ROOMS[code] = room
    return {"ok": True, "room": code, "player": pid, "name": name, "host": True}


def action_join_locked(payload):
    code = normalize_code(payload.get("room"))
    if len(code) != ROOM_CODE_LEN or any(ch not in ROOM_ALPHABET for ch in code):
        raise ActionError("Код комнаты — 4 буквы. Проверь код на экране хоста.")
    room = ROOMS.get(code)
    if room is None:
        raise ActionError("Комната не найдена. Проверь код комнаты.")
    if room.phase != "lobby":
        raise ActionError("Игра уже идёт. Попроси хоста завершить раунд — вход откроется в лобби.")
    name = sanitize_name(payload.get("name"))
    if not name:
        raise ActionError("Введи имя от 1 до 16 символов.")
    if name_taken(room, name):
        raise ActionError("В комнате уже есть игрок с таким именем. Выбери другое.")
    if len(room.order) >= MAX_PLAYERS:
        raise ActionError(f"В комнате уже максимум игроков ({MAX_PLAYERS}).")

    pid = new_player_id()
    room.add_player(pid, name)
    room.last_activity = time.time()
    broadcast_locked(room)
    return {"ok": True, "room": code, "player": pid, "name": name, "host": False}


def action_set_packs_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Темы раунда выбирает хост.")
    if room.phase != "lobby":
        raise ActionError("Темы можно менять только в лобби.")
    raw = payload.get("packs")
    if not isinstance(raw, list):
        raise ActionError("Некорректный список тем.")
    if room.game == "double":
        known = DOUBLE_PACKS_BY_ID
    elif room.game == "crocodile":
        known = EXPLAIN_PACKS_BY_ID
    elif room.game == "spy":
        known = PACKS_BY_ID
    else:
        raise ActionError("У этой игры нет выбора тем.")
    chosen = {str(item) for item in raw if str(item) in known}
    if not chosen:
        raise ActionError("Выбери хотя бы одну тему.")
    ordered = [pack_id for pack_id in known if pack_id in chosen]
    if room.game == "double":
        room.double_packs = ordered
    elif room.game == "crocodile":
        room.crocodile_packs = ordered
    else:
        room.packs = ordered
    broadcast_locked(room)
    return {"ok": True}


def action_set_game_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Игру выбирает хост.")
    if room.phase != "lobby":
        raise ActionError("Сменить игру можно только в лобби.")
    if payload.get("game") not in GAMES:
        raise ActionError("Такой игры нет.")
    room.game = payload["game"]
    broadcast_locked(room)
    return {"ok": True}


def action_set_look_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase not in ("lobby", "result"):
        raise ActionError("Переодеться можно до игры или после раунда.")
    raw = payload.get("look")
    if not isinstance(raw, dict):
        raise ActionError("Не получилось переодеться.")
    look = dict(room.players[pid]["look"])
    for key, count in LOOK_SPEC.items():
        value = raw.get(key, look[key])
        if type(value) is not int or not 0 <= value < count:
            raise ActionError("Такой одежды в шкафу нет.")
        look[key] = value
    room.players[pid]["look"] = look
    broadcast_locked(room)
    return {"ok": True}


def action_battle_write_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "battle_write":
        raise ActionError("Время на текст вышло.")
    verse = room.battle["verses"].get(pid)
    raw = payload.get("lines")
    if verse is None or not isinstance(raw, list) or len(raw) != len(verse["lines"]):
        raise ActionError("Не получилось принять текст.")
    if any(not isinstance(line, str) or len(line) > CHAT_MAX_LEN for line in raw):
        raise ActionError("Не получилось принять текст.")
    lines = [clean_text(line) for line in raw]
    if any(len(line) > BATTLE_LINE_MAX for line in lines):
        raise ActionError(f"Строчка длиннее {BATTLE_LINE_MAX} символов.")
    done = payload.get("done") is True
    if done and not any(lines):
        raise ActionError("Допиши хотя бы одну строчку.")
    verse["lines"] = lines
    # Черновик сохраняем молча: он пригодится, если время выйдет раньше.
    if done != (pid in room.battle["done"]):
        (room.battle["done"].add if done else room.battle["done"].discard)(pid)
        maybe_finish_writing_locked(room)
        broadcast_locked(room)
    return {"ok": True}


def action_battle_cheer_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "battle_perform":
        return {"ok": True}
    cheers = room.battle["cheers"]
    if cheers.get(pid, 0) < BATTLE_CHEERS_PER_PLAYER:
        cheers[pid] = cheers.get(pid, 0) + 1
        broadcast_locked(room)
    return {"ok": True}


def action_battle_vote_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "battle_vote":
        raise ActionError("Голосование уже закончилось.")
    target = payload.get("target")
    if target == pid:
        raise ActionError("За себя голосовать нельзя.")
    if target not in room.battle["order"] or target not in room.players:
        raise ActionError("Такого куплета нет.")
    room.votes[pid] = target
    maybe_finish_battle_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_set_time_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Время обсуждения выбирает хост.")
    if room.phase != "lobby":
        raise ActionError("Время можно менять только в лобби.")
    try:
        seconds = int(payload.get("seconds"))
    except (TypeError, ValueError):
        raise ActionError("Некорректное время обсуждения.")
    if seconds not in DISCUSS_OPTIONS:
        raise ActionError("Можно выбрать 2, 3 или 5 минут обсуждения.")
    room.discuss_seconds = seconds
    broadcast_locked(room)
    return {"ok": True}


def action_start_game_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Игру запускает хост.")
    if room.phase != "lobby":
        raise ActionError("Игра уже началась.")
    if len(room.order) < MIN_PLAYERS:
        raise ActionError(f"Нужно хотя бы {MIN_PLAYERS} игрока, чтобы начать.")
    offline = [room.players[p]["name"] for p in room.order if not room.is_online(p)]
    if offline:
        raise ActionError("Не все игроки в сети: " + ", ".join(offline) + ". Подожди или исключи их.")

    for player in room.players.values():
        player["score"] = 0
    room.round = 0
    room.last_spy_id = None
    room.last_explainer_id = None
    room.recent_words = []
    room.recent_riddles = []
    start_round_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def clean_text(raw):
    # Переводим любые пробельные символы (включая переводы строк) в пробелы,
    # убираем непечатаемые символы и схлопываем повторяющиеся пробелы.
    spaced = "".join(" " if ch.isspace() else ch for ch in raw)
    cleaned = "".join(ch for ch in spaced if ch.isprintable())
    return re.sub(r"\s+", " ", cleaned).strip()


def sanitize_chat_text(raw):
    if not isinstance(raw, str):
        return None
    cleaned = clean_text(raw)
    if not cleaned or len(cleaned) > CHAT_MAX_LEN:
        return None
    return cleaned


def action_chat_send_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase not in CHAT_PHASES:
        if room.phase == "roles":
            raise ActionError("Чат откроется, когда начнётся обсуждение.")
        if room.phase.startswith("battle"):
            raise ActionError("Чат откроется после выступлений.")
        if room.phase in ("quiz", "quiz_reveal"):
            raise ActionError("Сейчас идёт викторина — чат недоступен.")
        if room.phase in ("who_vote", "who_reveal", "fanta", "fanta_reveal"):
            raise ActionError("Сейчас не до чата — эта игра идёт без переписки.")
        raise ActionError("Сейчас чат недоступен — дождись конца последнего шанса шпиона.")
    text = sanitize_chat_text(payload.get("text"))
    if not text:
        raise ActionError(f"Сообщение должно быть от 1 до {CHAT_MAX_LEN} символов.")

    if room.phase == "crocodile" and room.crocodile:
        c = room.crocodile
        if pid == c["explainer_id"] and contains_word(text, c["word"]):
            raise ActionError("Нельзя называть загаданное слово!")

    room.chat_seq += 1
    message = {
        "id": room.chat_seq,
        "round": room.round,
        "phase": room.phase,
        "senderId": pid,
        "senderName": room.players[pid]["name"],
        "text": text,
        "ts": now_ms(),
    }
    room.chat.append(message)
    if len(room.chat) > CHAT_HISTORY_LIMIT:
        room.chat = room.chat[-CHAT_HISTORY_LIMIT:]

    if room.phase == "crocodile" and room.crocodile:
        c = room.crocodile
        if pid != c["explainer_id"] and c["guesser_id"] is None and contains_word(text, c["word"]):
            c["guesser_id"] = pid
            finish_crocodile_locked(room, "crocodile_guessed")
    elif room.phase == "letters" and room.letters:
        word = room.letters["words"][room.letters["index"]]
        if contains_word(text, word):
            letters_reveal_locked(room, pid)
    elif room.phase == "blitz" and room.blitz:
        question = room.blitz["questions"][room.blitz["index"]]
        if any(contains_word(text, answer) for answer in question["answers"]):
            blitz_reveal_locked(room, pid)

    broadcast_locked(room)
    return {"ok": True, "message": message}


def action_ready_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "roles":
        return {"ok": True}
    room.roles_ready.add(pid)
    maybe_start_discussion_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_end_discussion_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "discuss":
        raise ActionError("Обсуждение уже завершено.")
    require_host_locked(room, pid, "Завершить обсуждение досрочно может только хост.")
    transition_to_voting_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_vote_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "voting":
        raise ActionError("Голосование уже завершено.")
    target = payload.get("target")
    if not isinstance(target, str) or target not in room.players:
        raise ActionError("Игрок не найден.")
    if target == pid:
        raise ActionError("Нельзя голосовать за себя.")
    room.votes[pid] = target
    maybe_finalize_votes_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_spy_guess_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "spy_guess":
        raise ActionError("Сейчас не время угадывать слово.")
    if pid != room.spy_id:
        raise ActionError("Слово угадывает только шпион.")
    choice = payload.get("choice")
    if choice is not None and choice not in room.guess_options:
        raise ActionError("Такого варианта ответа нет.")
    cancel_room_timer_locked(room)
    room.phase_end_at = None
    room.guess_choice = choice
    room.guess_correct = bool(choice is not None and choice == room.secret["word"])
    room.guess_timed_out = False
    outcome = "spy_win_guess" if room.guess_correct else "locals_win"
    finish_round_locked(room, outcome)
    broadcast_locked(room)
    return {"ok": True}


def action_crocodile_skip_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Пропустить слово может только хост.")
    if room.phase != "crocodile":
        raise ActionError("Сейчас нечего пропускать.")
    finish_crocodile_locked(room, "crocodile_skip")
    broadcast_locked(room)
    return {"ok": True}


def action_quiz_answer_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "quiz" or not room.quiz:
        raise ActionError("Вопрос уже закрыт.")
    if pid in room.quiz["answers"]:
        raise ActionError("Ты уже ответил на этот вопрос.")
    choice = payload.get("choice")
    options = room.quiz["questions"][room.quiz["index"]]["options"]
    if type(choice) is not int or not 0 <= choice < len(options):
        raise ActionError("Такого варианта ответа нет.")
    elapsed = max(0, now_ms() - room.quiz["started_at"])
    room.quiz["answers"][pid] = {"choice": choice, "ms": elapsed}
    maybe_reveal_quiz_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_quiz_next_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Следующий вопрос запускает хост.")
    if room.phase != "quiz_reveal" or not room.quiz:
        raise ActionError("Сейчас не экран ответа.")
    advance_quiz_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_letters_next_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Следующее слово запускает хост.")
    if room.phase != "letters_reveal" or not room.letters:
        raise ActionError("Сейчас не экран ответа.")
    advance_letters_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_who_vote_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "who_vote" or not room.who:
        raise ActionError("Голосование уже закрыто.")
    target = payload.get("target")
    if target == pid:
        raise ActionError("Голосовать за себя нельзя.")
    if not isinstance(target, str) or target not in room.players:
        raise ActionError("Игрок не найден.")
    room.who["votes"][pid] = target
    maybe_reveal_who_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_who_next_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Следующий вопрос запускает хост.")
    if room.phase != "who_reveal" or not room.who:
        raise ActionError("Сейчас не экран итога.")
    advance_who_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_blitz_next_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Следующий вопрос запускает хост.")
    if room.phase != "blitz_reveal" or not room.blitz:
        raise ActionError("Сейчас не экран ответа.")
    advance_blitz_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_riddle_reveal_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Ответ открывает хост.")
    if room.phase != "riddle" or not room.riddle:
        raise ActionError("Сейчас не данетка.")
    finish_riddle_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_fanta_done_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase != "fanta" or not room.fanta:
        raise ActionError("Фант уже закрыт.")
    done = payload.get("done") is True
    current = room.fanta["playerId"]
    if pid != current:
        if not (pid == room.host_id and not done):
            raise ActionError("Этот фант выполняет другой игрок.")
    fanta_resolve_locked(room, done)
    broadcast_locked(room)
    return {"ok": True}


def action_fanta_next_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Следующий фант запускает хост.")
    if room.phase != "fanta_reveal" or not room.fanta:
        raise ActionError("Сейчас не экран фанта.")
    advance_fanta_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_next_round_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Следующий раунд запускает хост.")
    if room.phase != "result":
        raise ActionError("Сейчас не экран результатов.")
    if len(room.order) < MIN_PLAYERS:
        raise ActionError(f"Нужно хотя бы {MIN_PLAYERS} игрока, чтобы продолжить.")
    offline = [room.players[p]["name"] for p in room.order if not room.is_online(p)]
    if offline:
        raise ActionError("Не все игроки в сети: " + ", ".join(offline) + ". Подожди, пока они вернутся.")
    start_round_locked(room)
    broadcast_locked(room)
    return {"ok": True}


def action_to_lobby_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Завершить игру может только хост.")
    if room.phase != "result":
        raise ActionError("Завершить игру можно только после раунда.")
    cancel_and_clear_round_locked(room)
    room.phase = "lobby"
    room.round = 0
    for player in room.players.values():
        player["score"] = 0
    broadcast_locked(room)
    return {"ok": True}


def action_kick_locked(payload):
    room, pid = require_room_player_locked(payload)
    require_host_locked(room, pid, "Исключать игроков может только хост.")
    if room.phase != "lobby":
        raise ActionError("Исключать игроков можно только в лобби.")
    target = payload.get("target")
    if target == room.host_id:
        raise ActionError("Хост не может исключить себя.")
    if not isinstance(target, str) or target not in room.players:
        raise ActionError("Игрок не найден.")
    remove_player_locked(room, target, notify="kicked")
    broadcast_locked(room)
    return {"ok": True}


def action_leave_locked(payload):
    room, pid = require_room_player_locked(payload)
    if room.phase not in ("lobby", "result"):
        raise ActionError("Сейчас идёт раунд — дождись его окончания, чтобы выйти.")
    if pid == room.host_id:
        cancel_room_timer_locked(room)
        for other_pid in list(room.clients.keys()):
            send_event_to(room, other_pid, {"type": "closed", "reason": "host_left"})
        ROOMS.pop(room.code, None)
        return {"ok": True, "closed": True}

    remove_player_locked(room, pid)
    broadcast_locked(room)
    return {"ok": True, "closed": False}


ACTIONS = {
    "create": action_create_locked,
    "join": action_join_locked,
    "set_packs": action_set_packs_locked,
    "set_time": action_set_time_locked,
    "set_game": action_set_game_locked,
    "set_look": action_set_look_locked,
    "battle_write": action_battle_write_locked,
    "battle_cheer": action_battle_cheer_locked,
    "battle_vote": action_battle_vote_locked,
    "crocodile_skip": action_crocodile_skip_locked,
    "quiz_answer": action_quiz_answer_locked,
    "quiz_next": action_quiz_next_locked,
    "letters_next": action_letters_next_locked,
    "who_vote": action_who_vote_locked,
    "who_next": action_who_next_locked,
    "blitz_next": action_blitz_next_locked,
    "riddle_reveal": action_riddle_reveal_locked,
    "fanta_done": action_fanta_done_locked,
    "fanta_next": action_fanta_next_locked,
    "start_game": action_start_game_locked,
    "chat_send": action_chat_send_locked,
    "ready": action_ready_locked,
    "end_discussion": action_end_discussion_locked,
    "vote": action_vote_locked,
    "spy_guess": action_spy_guess_locked,
    "next_round": action_next_round_locked,
    "to_lobby": action_to_lobby_locked,
    "kick": action_kick_locked,
    "leave": action_leave_locked,
}


def handle_action(payload):
    action = payload.get("action") if isinstance(payload, dict) else None
    handler = ACTIONS.get(action)
    if handler is None:
        return {"ok": False, "error": "Неизвестное действие."}
    try:
        with ROOMS_LOCK:
            cleanup_rooms_locked()
            return handler(payload)
    except ActionError as err:
        return {"ok": False, "error": str(err)}
    except Exception:
        traceback.print_exc()
        return {"ok": False, "error": "Что-то пошло не так на сервере. Попробуй ещё раз."}


# ============================================================
#  HTTP + SSE СЕРВЕР
# ============================================================


def sse_encode(payload):
    return ("data: " + json.dumps(payload, ensure_ascii=False) + "\n\n").encode("utf-8")


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def log_message(self, fmt, *args):
        # Не засоряем консоль каждым запросом; ошибки печатаем отдельно.
        if os.environ.get("SPY_DEBUG"):
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    def end_headers(self):
        if getattr(self, "_static_no_cache", False):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/info":
            info = {
                "ok": True,
                "lanUrl": public_lan_url(),
                "lanUrls": [f"http://{ip}:{SERVER_PORT}" for ip in LAN_IPS],
                "port": SERVER_PORT,
            }
            self.send_json(info)
            return

        if path == "/api/state":
            qs = parse_qs(parsed.query)
            code = normalize_code((qs.get("room") or [""])[0])
            pid = (qs.get("player") or [""])[0]
            with ROOMS_LOCK:
                room = ROOMS.get(code)
                if room is None:
                    self.send_json({"ok": False, "error": "Комната не найдена — возможно, её уже закрыли."})
                    return
                if pid not in room.players:
                    self.send_json({"ok": False, "error": "Тебя нет в этой комнате. Войди заново по коду."})
                    return
                view = build_view(room, pid)
            self.send_json({"ok": True, "view": view})
            return

        if path == "/api/events":
            self.handle_events(parsed)
            return

        if path.startswith("/api/"):
            self.send_json({"ok": False, "error": "Неизвестный запрос."}, status=404)
            return

        self._static_no_cache = True
        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/action":
            self.send_json({"ok": False, "error": "Неизвестный запрос."}, status=404)
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > 100000:
                raise ValueError("bad length")
            raw = self.rfile.read(length)
            payload = json.loads(raw.decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("bad payload")
        except Exception:
            self.send_json({"ok": False, "error": "Некорректный запрос."}, status=400)
            return

        result = handle_action(payload)
        self.send_json(result)

    def _sse_begin(self):
        # Chunked framing — важно для прокси и туннелей (Cloudflare и т.п.):
        # без него внешний прокси может ждать конца ответа и не пропускать события.
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()

    def _sse_chunk(self, data):
        if not data:
            return
        self.wfile.write(("%X\r\n" % len(data)).encode("ascii") + data + b"\r\n")
        self.wfile.flush()

    def _sse_end(self):
        try:
            self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def handle_events(self, parsed):
        qs = parse_qs(parsed.query)
        code = normalize_code((qs.get("room") or [""])[0])
        pid = (qs.get("player") or [""])[0]

        error = None
        room = None
        client_queue = None

        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if room is None:
                error = "Комната не найдена — возможно, её уже закрыли или сервер перезапускали."
            elif pid not in room.players:
                error = "Тебя нет в этой комнате. Войди заново по коду."
            else:
                client_queue = queue.Queue()
                room.clients.setdefault(pid, []).append(client_queue)
                room.last_activity = time.time()
                # Новому соединению сразу уйдёт снимок состояния, остальным — обновление онлайна.
                broadcast_locked(room)

        self._sse_begin()

        if error:
            try:
                self._sse_chunk(sse_encode({"type": "error", "error": error}))
                self._sse_end()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            self.close_connection = True
            return

        try:
            while True:
                try:
                    payload = client_queue.get(timeout=HEARTBEAT_SECONDS)
                except queue.Empty:
                    with ROOMS_LOCK:
                        if code not in ROOMS:
                            break
                    self._sse_chunk(b": ping\n\n")
                    continue

                self._sse_chunk(sse_encode(payload))
                if payload.get("type") in ("kicked", "closed"):
                    break
        except (BrokenPipeError, ConnectionResetError, OSError, ValueError):
            pass
        finally:
            with ROOMS_LOCK:
                r = ROOMS.get(code)
                if r is not None:
                    queues = r.clients.get(pid)
                    if queues and client_queue in queues:
                        queues.remove(client_queue)
                        if not queues:
                            r.clients.pop(pid, None)
                            if pid in r.players:
                                r.last_activity = time.time()
                                handle_player_offline_locked(r, pid)
                            broadcast_locked(r)
            self._sse_end()
            self.close_connection = True


class SpyHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def cleanup_loop():
    while True:
        time.sleep(60)
        with ROOMS_LOCK:
            cleanup_rooms_locked()


def print_banner(port, lan_ips):
    public = public_lan_url()
    print("")
    print("=" * 62)
    print("  ПОДЪЕЗД, игры для компании")
    print("=" * 62)
    print(f"  Сервер запущен на порту {port}")
    print(f"  На этом устройстве:  http://localhost:{port}")
    if public:
        print(f"  На телефонах:        {public}")
        if len(lan_ips) > 1:
            for ip in lan_ips[1:]:
                print(f"  Другой адрес:        http://{ip}:{port}")
    else:
        print("  Не удалось определить Wi-Fi адрес автоматически.")
        print("  Узнай IP компьютера в сети и открой http://<IP>:" + str(port))
        print("  Либо запусти с PUBLIC_URL=http://<IP>:" + str(port) + " python3 server.py")
    print("")
    if PUBLIC_URL_ENV:
        print("  Используется адрес из PUBLIC_URL (например, туннель или хостинг).")
        print("  Телефоны могут быть в любой сети — Wi-Fi не обязателен.")
        print(f"  QR-код в лобби ведёт на {public or PUBLIC_URL_ENV}")
    else:
        print("  Телефоны и компьютер должны быть в одной Wi-Fi сети.")
        print("  Если телефоны не открывают адрес — разреши Python доступ")
        print("  в брандмауэре (появится запрос при первом запуске).")
    print("  Не закрывай это окно, пока идёт игра. Остановить: Ctrl+C")
    print("=" * 62)
    print("")
    sys.stdout.flush()


def main():
    global SERVER_PORT, LAN_IPS

    parser = argparse.ArgumentParser(description="Локальный сервер игр «Подъезд»")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", "8080")),
        help="порт сервера (по умолчанию 8080; если занят — попробует следующие)",
    )
    parser.add_argument("--host", default="0.0.0.0", help="адрес для прослушивания (по умолчанию все интерфейсы)")
    args = parser.parse_args()

    LAN_IPS = detect_lan_ips()

    server = None
    actual_port = args.port
    last_error = None
    for candidate in range(args.port, args.port + 20):
        try:
            server = SpyHTTPServer((args.host, candidate), Handler)
            actual_port = candidate
            break
        except OSError as err:
            last_error = err
    if server is None:
        print(f"Не удалось запустить сервер на портах {args.port}–{args.port + 19}: {last_error}")
        print("Попробуй указать другой порт: python3 server.py --port 9000")
        sys.exit(1)

    if actual_port != args.port:
        print(f"Порт {args.port} занят — использую {actual_port}.")

    SERVER_PORT = actual_port

    cleanup_thread = threading.Thread(target=cleanup_loop, daemon=True)
    cleanup_thread.start()

    print_banner(actual_port, LAN_IPS)

    try:
        server.serve_forever(poll_interval=0.3)
    except KeyboardInterrupt:
        print("\nОстанавливаю сервер…")
    finally:
        server.server_close()
        with ROOMS_LOCK:
            for room in ROOMS.values():
                cancel_room_timer_locked(room)


if __name__ == "__main__":
    main()
