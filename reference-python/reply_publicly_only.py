import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

from reply_to_keyword_comments import (
    COMMENTS_CACHE_FILE,
    MAX_CONSECUTIVE_FAILURES,
    ApplicationRateLimitReached,
    load_processed_comment_ids,
    owner_already_replied,
    parse_instagram_timestamp,
    send_public_reply,
)

PUBLICLY_ACKNOWLEDGED_FILE = Path(__file__).parent / "publicly_acknowledged_comments.json"
PUBLIC_REPLY_TEXTS = [
    "Lo tienes en tu bandeja de mensajes 🩶",
    "Ya lo tienes en tus DM 💌",
    "Te lo he enviado por mensaje privado 📩",
    "Revisa tus mensajes, ahí lo tienes ✉️",
    "¡Listo! Mira en tu bandeja de mensajes 🤍",
]


def load_publicly_acknowledged_ids():
    if not PUBLICLY_ACKNOWLEDGED_FILE.exists():
        return set()
    return set(json.loads(PUBLICLY_ACKNOWLEDGED_FILE.read_text()))


def save_publicly_acknowledged_ids(comment_ids):
    PUBLICLY_ACKNOWLEDGED_FILE.write_text(json.dumps(sorted(comment_ids)))


def reply_text_for_comment(comment_id):
    variant_index = int(hashlib.sha1(comment_id.encode()).hexdigest(), 16) % len(PUBLIC_REPLY_TEXTS)
    return PUBLIC_REPLY_TEXTS[variant_index]


def select_comments_to_acknowledge(comments, target_comment_ids, own_username, already_handled_ids):
    selected = [
        comment
        for comment in comments
        if comment["id"] in target_comment_ids
        and comment["id"] not in already_handled_ids
        and not owner_already_replied(comment, own_username)
    ]
    return sorted(selected, key=lambda comment: parse_instagram_timestamp(comment["timestamp"]))


def acknowledge_publicly(comments_to_acknowledge, access_token, pause_seconds, acknowledged_ids):
    consecutive_failures = 0
    for comment in comments_to_acknowledge:
        if consecutive_failures >= MAX_CONSECUTIVE_FAILURES:
            print(f"STOPPING: {MAX_CONSECUTIVE_FAILURES} failures in a row.", file=sys.stderr)
            return
        try:
            send_public_reply(comment["id"], reply_text_for_comment(comment["id"]), access_token)
        except ApplicationRateLimitReached as error:
            print(f"STOPPING: Instagram application rate limit reached. {error}")
            return
        except RuntimeError as error:
            consecutive_failures += 1
            print(f"  PUBLIC REPLY FAILED for {comment['id']} @{comment.get('username')}: {error}", file=sys.stderr)
            time.sleep(pause_seconds)
            continue
        consecutive_failures = 0
        acknowledged_ids.add(comment["id"])
        save_publicly_acknowledged_ids(acknowledged_ids)
        print(f"  Public reply sent for {comment['id']} @{comment.get('username')}", flush=True)
        time.sleep(pause_seconds)


def main():
    parser = argparse.ArgumentParser(description="Public reply only to comments that already got a DM. Dry run by default.")
    parser.add_argument("--target-comment-ids-file", required=True)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--pause-seconds", type=float, default=2.0)
    parser.add_argument("--send", action="store_true")
    args = parser.parse_args()

    own_username = os.environ["IG_USERNAME"]
    access_token = os.environ["IG_ACCESS_TOKEN"]
    target_comment_ids = set(json.loads(Path(args.target_comment_ids_file).read_text()))
    comments = json.loads(COMMENTS_CACHE_FILE.read_text())["comments"]
    acknowledged_ids = load_publicly_acknowledged_ids()
    already_handled_ids = acknowledged_ids | load_processed_comment_ids()

    selected = select_comments_to_acknowledge(comments, target_comment_ids, own_username, already_handled_ids)
    if args.limit:
        selected = selected[: args.limit]
    print(f"Targets in file: {len(target_comment_ids)}. To acknowledge in this run (oldest first): {len(selected)}")
    for comment in selected:
        print(f"  - {comment['id']} @{comment.get('username')} [{comment['timestamp']}] -> {reply_text_for_comment(comment['id'])}")

    if not args.send:
        print("DRY RUN: nothing was sent.")
        return
    if input(f"About to post {len(selected)} PUBLIC replies for REAL. Type SEND to continue: ") != "SEND":
        print("Cancelled.")
        return
    acknowledge_publicly(selected, access_token, args.pause_seconds, acknowledged_ids)


if __name__ == "__main__":
    main()
