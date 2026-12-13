#!/usr/bin/env python3
"""Fetch one competitor's public pages and print cleaned text as JSON.

Runs in its own sandbox (one per competitor). Standard library only.

Usage: python3 fetch_pages.py competitor.json
competitor.json: {"id", "name", "pricingUrl", "changelogUrl", "newsQuery"}
Output: {"id", "pages": [{"kind", "url", "ok", "text" | "error"}]}
"""
import html.parser
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

MAX_CHARS = 20000
UA = "Mozilla/5.0 (compatible; RunwayRadar/0.1; public pricing monitor)"


class TextOnly(html.parser.HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "head", "template", "nav", "header", "footer"}
    BLOCK = {"p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "section", "article", "br", "td", "th"}

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.out = []

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.depth += 1
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.depth:
            self.depth -= 1

    def handle_data(self, data):
        if not self.depth:
            self.out.append(data)


def clean(raw_html):
    p = TextOnly()
    p.feed(raw_html)
    lines = [re.sub(r"\s+", " ", l).strip() for l in "".join(p.out).splitlines()]
    return "\n".join(l for l in lines if l)[:MAX_CHARS]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en-US"})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read().decode(r.headers.get_content_charset() or "utf-8", errors="replace")


def news(query):
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": query + " when:14d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
    root = ET.fromstring(get(url))
    items = []
    for it in root.iter("item"):
        items.append(f"{it.findtext('pubDate', '')} | {it.findtext('title', '')} | {it.findtext('link', '')}")
    return url, "\n".join(items[:15])


def main():
    c = json.load(open(sys.argv[1]))
    pages = []
    for kind, key in (("pricing", "pricingUrl"), ("changelog", "changelogUrl")):
        url = c.get(key)
        if not url:
            continue
        try:
            pages.append({"kind": kind, "url": url, "ok": True, "text": clean(get(url))})
        except Exception as e:  # report per page; one failure shouldn't sink the run
            pages.append({"kind": kind, "url": url, "ok": False, "error": str(e)[:300]})
    if c.get("newsQuery"):
        try:
            url, text = news(c["newsQuery"])
            pages.append({"kind": "news", "url": url, "ok": True, "text": text})
        except Exception as e:
            pages.append({"kind": "news", "url": "news.google.com", "ok": False, "error": str(e)[:300]})
    print(json.dumps({"id": c["id"], "pages": pages}))


if __name__ == "__main__":
    main()
