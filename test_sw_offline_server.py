#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — the stand-in for GitHub Pages that test_sw_offline_browser.cjs drives.
Not run by hand: the gate starts it as  python3 -I test_sw_offline_server.py <dir> <port> <control.json> <log>

Serves the app files the way GitHub Pages does (max-age=600, ETag, gzip,
Vary: Accept-Encoding), bound to 127.0.0.1 — never "localhost", which Chrome
resolves to ::1 (the 2026-08-13 lesson). The gate steers it by rewriting
control.json, re-read on every request:

  version        stamped into service-worker.js CACHE_VERSION (a "deploy")
  htmlTag        a <meta name="gate-build"> injected after <title> (a page change)
  mode           "up" | "down" (every connection dropped: airplane mode)
                      | "hang" (accepted, never answered: plane Wi-Fi, no internet)
  drop           paths whose connection is dropped
  downAfterDrop  once a drop fires, the whole network goes down (signal lost mid-download)
"""
import gzip, hashlib, json, os, re, sys, time
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SERVE_DIR, PORT, CONTROL, LOG = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
ROOT = os.path.realpath(SERVE_DIR)
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
         '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg'}


def control():
    try:
        with open(CONTROL) as f:
            return json.load(f)
    except Exception:
        return {}


def set_control(c):
    with open(CONTROL + '.tmp', 'w') as f:
        json.dump(c, f)
    os.replace(CONTROL + '.tmp', CONTROL)


def log(msg):
    with open(LOG, 'a') as f:
        f.write('%.3f %s\n' % (time.time(), msg))


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.path.split('?')[0].split('#')[0]
        c = control()
        mode = c.get('mode', 'up')
        if mode == 'down':
            log('DOWN ' + path)
            self.close_connection = True
            return
        if mode == 'hang':
            log('HANG ' + path)
            time.sleep(90)
            self.close_connection = True
            return
        if path in c.get('drop', []):
            log('DROP ' + path)
            if c.get('downAfterDrop'):
                c['mode'] = 'down'
                set_control(c)
            self.close_connection = True
            return
        rel = 'index.html' if path == '/' else path.lstrip('/')
        full = os.path.realpath(os.path.join(ROOT, rel))
        if not full.startswith(ROOT + os.sep) or not os.path.isfile(full):
            self.send_response(404)
            self.send_header('Content-Length', '3')
            self.end_headers()
            self.wfile.write(b'404')
            log('404 ' + path)
            return
        with open(full, 'rb') as f:
            data = f.read()
        if rel == 'service-worker.js' and c.get('version'):
            data = re.sub(rb"const CACHE_VERSION = '[^']*';",
                          b"const CACHE_VERSION = '" + c['version'].encode() + b"';", data)
        if rel == 'index.html' and c.get('htmlTag'):
            data = data.replace(b'<title>Notebuilt</title>',
                                b'<title>Notebuilt</title><meta name="gate-build" content="' + c['htmlTag'].encode() + b'">', 1)
        etag = 'W/"' + hashlib.sha1(data).hexdigest()[:16] + '"'
        if self.headers.get('If-None-Match') == etag:
            self.send_response(304)
            self.send_header('ETag', etag)
            self.send_header('Cache-Control', 'max-age=600')
            self.end_headers()
            log('304 ' + path)
            return
        ext = os.path.splitext(rel)[1]
        headers = {'Content-Type': TYPES.get(ext, 'application/octet-stream'), 'Cache-Control': 'max-age=600',
                   'Vary': 'Accept-Encoding', 'ETag': etag, 'Last-Modified': formatdate(usegmt=True),
                   'Access-Control-Allow-Origin': '*'}
        if ext in ('.html', '.js', '.webmanifest') and 'gzip' in (self.headers.get('Accept-Encoding') or ''):
            data = gzip.compress(data)
            headers['Content-Encoding'] = 'gzip'
        self.send_response(200)
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            log('CLIENT GONE ' + path)   # the browser gave up on this request; normal in these tests
            return
        log('200 ' + path)


ThreadingHTTPServer.daemon_threads = True
ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
