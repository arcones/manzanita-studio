import argparse
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path

from reply_to_keyword_comments import (
    COMMENTS_CACHE_FILE,
    ApplicationRateLimitReached,
    call_graph_api,
    normalize_text,
    owner_already_replied,
    parse_instagram_timestamp,
)

CONVERSATIONS_CACHE_FILE = Path(__file__).parent / "conversations_cache.json"
REPORT_FILE = Path(__file__).parent / "dm_check_report.json"
CONVERSATIONS_PAGE_SIZE = 20
MINIMUM_PAGE_SIZE = 2
MESSAGES_PER_CONVERSATION = 15
PAUSE_SECONDS_BETWEEN_PAGES = 1.5
GUIDE_LINK_FRAGMENT = "drive.google.com"
CONVERSATION_FIELDS = (
    f"participants,updated_time,messages.limit({MESSAGES_PER_CONVERSATION}){{from,created_time,message}}"
)


def load_conversations_cache():
    if not CONVERSATIONS_CACHE_FILE.exists():
        return {"conversations": [], "next_cursor": None, "complete": False}
    return json.loads(CONVERSATIONS_CACHE_FILE.read_text())


def save_conversations_cache(cache):
    CONVERSATIONS_CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False))


def fetch_conversation_page(instagram_user_id, access_token, cursor):
    page_size = CONVERSATIONS_PAGE_SIZE
    while True:
        parameters = {"platform": "instagram", "fields": CONVERSATION_FIELDS, "limit": page_size}
        if cursor:
            parameters["after"] = cursor
        try:
            return call_graph_api("GET", f"{instagram_user_id}/conversations", access_token, parameters)
        except RuntimeError as error:
            if "reduce the amount of data" not in str(error) or page_size <= MINIMUM_PAGE_SIZE:
                raise
            page_size = max(MINIMUM_PAGE_SIZE, page_size // 2)
            print(f"Page too heavy, retrying with {page_size} conversations", flush=True)


def fetch_conversations_into_cache(instagram_user_id, access_token, maximum_pages):
    cache = load_conversations_cache()
    if cache["complete"]:
        print(f"Conversations cache is complete ({len(cache['conversations'])} conversations).")
        return cache
    pages_fetched = 0
    while pages_fetched < maximum_pages:
        try:
            page = fetch_conversation_page(instagram_user_id, access_token, cache["next_cursor"])
        except ApplicationRateLimitReached as error:
            print(f"STOPPING: Instagram application rate limit reached after {pages_fetched} pages. {error}")
            break
        cache["conversations"].extend(page.get("data", []))
        cache["next_cursor"] = page.get("paging", {}).get("cursors", {}).get("after")
        cache["complete"] = "next" not in page.get("paging", {})
        save_conversations_cache(cache)
        pages_fetched += 1
        print(f"Page {pages_fetched}: {len(cache['conversations'])} conversations so far", flush=True)
        if cache["complete"]:
            break
        time.sleep(PAUSE_SECONDS_BETWEEN_PAGES)
    return cache


def conversations_by_username(conversations, own_username):
    by_username = {}
    for conversation in conversations:
        for participant in conversation.get("participants", {}).get("data", []):
            if participant.get("username") != own_username:
                by_username[participant["username"]] = conversation
    return by_username


def unanswered_keyword_comments(comments, keyword, own_username):
    normalized_keyword = normalize_text(keyword)
    return [
        comment
        for comment in comments
        if normalized_keyword in normalize_text(comment.get("text", ""))
        and comment.get("username") != own_username
        and not owner_already_replied(comment, own_username)
    ]


def owner_messages_after_comment(conversation, comment, own_username):
    comment_time = parse_instagram_timestamp(comment["timestamp"])
    return [
        message
        for message in conversation.get("messages", {}).get("data", [])
        if message.get("from", {}).get("username") == own_username
        and parse_instagram_timestamp(message["created_time"]) > comment_time
    ]


def classify_comment_by_dm(comment, conversation, own_username):
    if conversation is None:
        return "no_conversation_found"
    messages = owner_messages_after_comment(conversation, comment, own_username)
    if not messages:
        return "conversation_without_dm_after_comment"
    if any(GUIDE_LINK_FRAGMENT in message.get("message", "") for message in messages):
        return "dm_with_guide_link"
    return "dm_without_guide_link"


def build_report(comments, conversations, keyword, own_username):
    by_username = conversations_by_username(conversations, own_username)
    report = {}
    for comment in unanswered_keyword_comments(comments, keyword, own_username):
        category = classify_comment_by_dm(comment, by_username.get(comment.get("username")), own_username)
        report.setdefault(category, []).append(
            {"id": comment["id"], "username": comment.get("username"), "timestamp": comment["timestamp"]}
        )
    return report


def main():
    parser = argparse.ArgumentParser(description="Read-only: which unanswered comments already received a DM.")
    parser.add_argument("--media-id", required=True)
    parser.add_argument("--keyword", required=True)
    parser.add_argument("--fetch-conversations", action="store_true")
    parser.add_argument("--maximum-pages", type=int, default=60)
    args = parser.parse_args()

    access_token = os.environ["IG_ACCESS_TOKEN"]
    instagram_user_id = os.environ["IG_USER_ID"]
    own_username = os.environ["IG_USERNAME"]

    if args.fetch_conversations:
        cache = fetch_conversations_into_cache(instagram_user_id, access_token, args.maximum_pages)
    else:
        cache = load_conversations_cache()
    comments = json.loads(COMMENTS_CACHE_FILE.read_text())["comments"]

    print(f"Conversations in cache: {len(cache['conversations'])} (complete: {cache['complete']})")
    report = build_report(comments, cache["conversations"], args.keyword, own_username)
    REPORT_FILE.write_text(json.dumps(report, ensure_ascii=False, indent=1))
    for category, entries in sorted(report.items()):
        print(f"  {category}: {len(entries)}")
    print(f"Details in {REPORT_FILE.name}")
    print(f"Report generated at {datetime.now().isoformat(timespec='seconds')}")


if __name__ == "__main__":
    sys.exit(main())
