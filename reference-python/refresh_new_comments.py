import json
import os
import sys
from datetime import datetime, timezone

from reply_to_keyword_comments import COMMENTS_CACHE_FILE, COMMENTS_PAGE_SIZE, call_graph_api

COMMENT_FIELDS = "id,text,username,timestamp,replies{username,text}"


def fetch_comments_newer_than_cache(media_id, access_token, known_comment_ids):
    new_comments = []
    parameters = {"fields": COMMENT_FIELDS, "limit": COMMENTS_PAGE_SIZE}
    pages_read = 0
    while True:
        page = call_graph_api("GET", f"{media_id}/comments", access_token, parameters)
        pages_read += 1
        page_comments = page.get("data", [])
        new_comments.extend(comment for comment in page_comments if comment["id"] not in known_comment_ids)
        reached_known_comment = any(comment["id"] in known_comment_ids for comment in page_comments)
        next_cursor = page.get("paging", {}).get("cursors", {}).get("after")
        if reached_known_comment or "next" not in page.get("paging", {}) or not next_cursor:
            return new_comments, pages_read
        parameters["after"] = next_cursor


def main():
    media_id = sys.argv[1]
    access_token = os.environ["IG_ACCESS_TOKEN"]
    cache = json.loads(COMMENTS_CACHE_FILE.read_text())
    known_comment_ids = {comment["id"] for comment in cache["comments"]}
    new_comments, pages_read = fetch_comments_newer_than_cache(media_id, access_token, known_comment_ids)
    cache["comments"] = new_comments + cache["comments"]
    cache["fetched_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    COMMENTS_CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False))
    print(f"Pages read: {pages_read}. New comments added: {len(new_comments)}. Total in cache: {len(cache['comments'])}")


if __name__ == "__main__":
    main()
