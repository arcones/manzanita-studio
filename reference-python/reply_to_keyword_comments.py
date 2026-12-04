import argparse
import json
import os
import random
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

GRAPH_BASE_URL = "https://graph.facebook.com"
GRAPH_API_VERSION = "v23.0"
PRIVATE_REPLY_WINDOW = timedelta(days=7)
PROCESSED_COMMENTS_FILE = Path(__file__).parent / "processed_comments.json"
COMMENTS_CACHE_FILE = Path(__file__).parent / "comments_cache.json"
COMMENTS_PAGE_SIZE = 100
MAX_CONSECUTIVE_FAILURES = 3
APPLICATION_RATE_LIMIT_ERROR_CODE = 4


class ApplicationRateLimitReached(RuntimeError):
    pass


def normalize_text(text):
    decomposed = unicodedata.normalize("NFKD", text)
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    return without_accents.lower()


def extract_graph_error_code(raw_error_body):
    try:
        return json.loads(raw_error_body).get("error", {}).get("code")
    except ValueError:
        return None


def call_graph_api(method, path, access_token, parameters=None, json_body=None):
    query = dict(parameters or {})
    query["access_token"] = access_token
    url = f"{GRAPH_BASE_URL}/{GRAPH_API_VERSION}/{path}?{urllib.parse.urlencode(query)}"
    data = json.dumps(json_body).encode() if json_body is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raw_error_body = error.read().decode()
        message = f"HTTP {error.code} on {method} {path}: {raw_error_body}"
        if extract_graph_error_code(raw_error_body) == APPLICATION_RATE_LIMIT_ERROR_CODE:
            raise ApplicationRateLimitReached(message) from error
        raise RuntimeError(message) from error


def fetch_all_comments_from_instagram(media_id, access_token):
    comments = []
    parameters = {"fields": "id,text,username,timestamp,replies{username,text}", "limit": COMMENTS_PAGE_SIZE}
    page = call_graph_api("GET", f"{media_id}/comments", access_token, parameters)
    while True:
        comments.extend(page.get("data", []))
        next_page_url = page.get("paging", {}).get("next")
        if not next_page_url:
            return comments
        with urllib.request.urlopen(next_page_url) as response:
            page = json.load(response)


def load_comments(media_id, access_token, refresh_comments):
    if COMMENTS_CACHE_FILE.exists() and not refresh_comments:
        cache = json.loads(COMMENTS_CACHE_FILE.read_text())
        if cache["media_id"] == media_id:
            print(f"Using cached comments fetched at {cache['fetched_at']} (use --refresh-comments to fetch again)")
            return cache["comments"]
    comments = fetch_all_comments_from_instagram(media_id, access_token)
    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    COMMENTS_CACHE_FILE.write_text(json.dumps({"media_id": media_id, "fetched_at": fetched_at, "comments": comments}))
    print(f"Fetched {len(comments)} comments from Instagram and cached them")
    return comments


def load_processed_comment_ids():
    if not PROCESSED_COMMENTS_FILE.exists():
        return set()
    return set(json.loads(PROCESSED_COMMENTS_FILE.read_text()))


def save_processed_comment_ids(comment_ids):
    PROCESSED_COMMENTS_FILE.write_text(json.dumps(sorted(comment_ids), indent=2))


def parse_instagram_timestamp(raw_timestamp):
    return datetime.strptime(raw_timestamp, "%Y-%m-%dT%H:%M:%S%z")


def owner_already_replied(comment, own_username):
    replies = comment.get("replies", {}).get("data", [])
    return any(reply.get("username") == own_username for reply in replies)


def classify_comments(comments, keyword, own_username, processed_comment_ids, ignore_comments_after=None):
    now = datetime.now(timezone.utc)
    normalized_keyword = normalize_text(keyword)
    buckets = {"to_process": [], "expired": [], "already_handled": [], "no_keyword": [], "handled_elsewhere": []}
    for comment in comments:
        if normalized_keyword not in normalize_text(comment.get("text", "")):
            buckets["no_keyword"].append(comment)
        elif ignore_comments_after and parse_instagram_timestamp(comment["timestamp"]) > ignore_comments_after:
            buckets["handled_elsewhere"].append(comment)
        elif comment["id"] in processed_comment_ids or owner_already_replied(comment, own_username):
            buckets["already_handled"].append(comment)
        elif comment.get("username") == own_username:
            buckets["already_handled"].append(comment)
        elif now - parse_instagram_timestamp(comment["timestamp"]) > PRIVATE_REPLY_WINDOW:
            buckets["expired"].append(comment)
        else:
            buckets["to_process"].append(comment)
    buckets["to_process"].sort(key=lambda comment: parse_instagram_timestamp(comment["timestamp"]))
    return buckets


def send_private_reply(instagram_user_id, comment_id, message, access_token):
    return call_graph_api(
        "POST",
        f"{instagram_user_id}/messages",
        access_token,
        json_body={"recipient": {"comment_id": comment_id}, "message": {"text": message}},
    )


def send_public_reply(comment_id, message, access_token):
    return call_graph_api("POST", f"{comment_id}/replies", access_token, parameters={"message": message})


def print_comment_list(title, comments):
    print(f"\n{title}: {len(comments)}")
    for comment in comments:
        print(f"  - {comment['id']} @{comment.get('username')} [{comment['timestamp']}] {comment.get('text', '')!r}")


def print_comment_count(title, comments):
    print(f"{title}: {len(comments)}")


def confirm_real_run(pending_count):
    answer = input(f"\nAbout to send {pending_count} DMs + public replies for REAL. Type SEND to continue: ")
    return answer.strip() == "SEND"


def report_rate_limit_and_stop(error, handled_count):
    print(f"\nSTOPPING: Instagram application rate limit reached after {handled_count} comments in this run. "
          f"Wait at least an hour before running again.\n{error}", file=sys.stderr)


def process_pending_comments(pending_comments, args, access_token, instagram_user_id, processed_comment_ids):
    consecutive_failures = 0
    handled_count = 0
    for comment in pending_comments:
        if consecutive_failures >= MAX_CONSECUTIVE_FAILURES:
            print(f"STOPPING: {MAX_CONSECUTIVE_FAILURES} DM failures in a row. Check the errors above before retrying.", file=sys.stderr)
            return
        try:
            send_private_reply(instagram_user_id, comment["id"], args.dm_text, access_token)
        except ApplicationRateLimitReached as error:
            report_rate_limit_and_stop(error, handled_count)
            return
        except RuntimeError as error:
            consecutive_failures += 1
            print(f"  DM FAILED for {comment['id']} (public reply skipped): {error}", file=sys.stderr)
            time.sleep(args.pause_seconds)
            continue
        consecutive_failures = 0
        handled_count += 1
        processed_comment_ids.add(comment["id"])
        save_processed_comment_ids(processed_comment_ids)
        print(f"  DM sent for {comment['id']} @{comment.get('username')}", flush=True)
        try:
            send_public_reply(comment["id"], random.choice(args.public_reply_texts), access_token)
            print(f"  Public reply sent for {comment['id']}", flush=True)
        except ApplicationRateLimitReached as error:
            print(f"  DM sent but PUBLIC REPLY MISSING for {comment['id']} @{comment.get('username')}", file=sys.stderr)
            report_rate_limit_and_stop(error, handled_count)
            return
        except RuntimeError as error:
            print(f"  PUBLIC REPLY FAILED for {comment['id']} (DM was sent): {error}", file=sys.stderr)
        time.sleep(args.pause_seconds)


def build_argument_parser():
    parser = argparse.ArgumentParser(description="DM + reply to keyword comments on an Instagram post. Dry run by default.")
    parser.add_argument("--media-id", required=True)
    parser.add_argument("--keyword", default="")
    parser.add_argument("--only-comment-ids-file", default=None, help="JSON list of comment ids; only these are considered and the keyword is ignored")
    parser.add_argument("--dm-text", required=True)
    parser.add_argument("--public-reply-text", dest="public_reply_texts", nargs="+", required=True, help="One or more variants; one is picked at random per comment")
    parser.add_argument("--limit", type=int, default=None, help="Process at most N comments, oldest first")
    parser.add_argument("--pause-seconds", type=float, default=6.0, help="Pause between comments to stay under Instagram rate limits")
    parser.add_argument("--ignore-comments-after", default=None, help="ISO 8601 with offset, e.g. 2026-11-29T00:30:00+01:00. Newer comments are skipped")
    parser.add_argument("--refresh-comments", action="store_true", help="Fetch comments from Instagram again instead of using the cache")
    parser.add_argument("--send", action="store_true", help="Disable dry run. Still asks for typed confirmation.")
    return parser


def main():
    parser = build_argument_parser()
    args = parser.parse_args()
    if not args.keyword and not args.only_comment_ids_file:
        parser.error("either --keyword or --only-comment-ids-file is required")
    access_token = os.environ["IG_ACCESS_TOKEN"]
    instagram_user_id = os.environ["IG_USER_ID"]
    own_username = os.environ["IG_USERNAME"]

    comments = load_comments(args.media_id, access_token, args.refresh_comments)
    if args.only_comment_ids_file:
        allowed_comment_ids = set(json.loads(Path(args.only_comment_ids_file).read_text()))
        comments = [comment for comment in comments if comment["id"] in allowed_comment_ids]
    processed_comment_ids = load_processed_comment_ids()
    ignore_comments_after = datetime.fromisoformat(args.ignore_comments_after) if args.ignore_comments_after else None
    buckets = classify_comments(comments, args.keyword, own_username, processed_comment_ids, ignore_comments_after)
    pending_comments = buckets["to_process"][: args.limit]

    print(f"Total comments: {len(comments)}")
    print_comment_count("Without keyword (ignored)", buckets["no_keyword"])
    print_comment_count(f"Newer than {args.ignore_comments_after} (handled by another tool, ignored)", buckets["handled_elsewhere"])
    print_comment_count("Already handled (ignored)", buckets["already_handled"])
    print_comment_list("Older than 7 days (private reply impossible)", buckets["expired"])
    print_comment_count("Pending in total", buckets["to_process"])
    print_comment_list("TO PROCESS IN THIS RUN (oldest first)", pending_comments)

    if not args.send:
        print("\nDRY RUN: nothing was sent. Use --send to act for real.")
        return
    if not pending_comments or not confirm_real_run(len(pending_comments)):
        print("Aborted, nothing was sent.")
        return
    process_pending_comments(pending_comments, args, access_token, instagram_user_id, processed_comment_ids)


if __name__ == "__main__":
    main()
