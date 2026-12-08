#!/usr/bin/env python3
"""Lightweight UDP/TCP DNS forwarder backed by /shared/hosts."""

import os
import pathlib
import socket
import struct
import threading
import time

HOSTS_FILE = pathlib.Path(os.environ.get("SIM_HOSTS_FILE", "/shared/hosts"))


def load_upstreams():
    servers = []
    resolv = pathlib.Path("/etc/resolv.conf")
    if resolv.is_file():
        for line in resolv.read_text(encoding="utf-8", errors="ignore").splitlines():
            parts = line.strip().split()
            if len(parts) >= 2 and parts[0] == "nameserver" and not parts[1].startswith("127."):
                servers.append(parts[1])
    return servers or ["1.1.1.1", "8.8.8.8"]


def load_hosts() -> dict:
    mapping = {}
    if not HOSTS_FILE.is_file():
        return mapping
    for line in HOSTS_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.split("#", 1)[0].strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        ip = parts[0]
        try:
            socket.inet_aton(ip)
        except OSError:
            continue
        for name in parts[1:]:
            mapping[name.lower().rstrip(".")] = ip
    return mapping


def parse_qname(packet: bytes, offset: int):
    labels = []
    while offset < len(packet):
        length = packet[offset]
        offset += 1
        if length == 0:
            break
        if length >= 64:
            return None, offset
        labels.append(packet[offset:offset + length].decode("utf-8", errors="ignore"))
        offset += length
    return ".".join(labels).lower(), offset


def build_a_response(query: bytes, qend: int, ip: str) -> bytes:
    txid = query[:2]
    flags = struct.pack("!H", 0x8180)
    counts = struct.pack("!HHHH", 1, 1, 0, 0)
    question = query[12:qend]
    answer = struct.pack("!HHHLH", 0xC00C, 1, 1, 5, 4) + socket.inet_aton(ip)
    return txid + flags + counts + question + answer


def build_nodata_response(query: bytes, qend: int) -> bytes:
    txid = query[:2]
    flags = struct.pack("!H", 0x8180)
    counts = struct.pack("!HHHH", 1, 0, 0, 0)
    return txid + flags + counts + query[12:qend]


def forward_udp(query: bytes, upstreams: list) -> bytes:
    for srv in upstreams:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(3.0)
        try:
            sock.sendto(query, (srv, 53))
            data, _ = sock.recvfrom(4096)
            return data
        except OSError:
            continue
        finally:
            sock.close()
    txid = query[:2]
    return txid + struct.pack("!HHHHH", 0x8182, 0, 0, 0, 0)


def resolve_query(query: bytes, upstreams: list) -> bytes:
    if len(query) < 12:
        return b""
    qdcount = struct.unpack("!H", query[4:6])[0]
    if qdcount < 1:
        return forward_udp(query, upstreams)
    qname, pos = parse_qname(query, 12)
    if not qname or pos + 4 > len(query):
        return forward_udp(query, upstreams)
    qtype, qclass = struct.unpack("!HH", query[pos:pos + 4])
    qend = pos + 4
    hosts = load_hosts()
    ip = hosts.get(qname)
    if ip and qclass == 1:
        if qtype == 1:
            return build_a_response(query, qend, ip)
        if qtype == 28:
            return build_nodata_response(query, qend)
    return forward_udp(query, upstreams)


def serve_udp(upstreams: list):
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("0.0.0.0", 53))

    def handle(data: bytes, addr):
        resp = resolve_query(data, upstreams)
        if resp:
            sock.sendto(resp, addr)

    while True:
        data, addr = sock.recvfrom(4096)
        threading.Thread(target=handle, args=(data, addr), daemon=True).start()


def serve_tcp(upstreams: list):
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", 53))
    srv.listen(32)

    def handle(conn: socket.socket):
        try:
            conn.settimeout(5.0)
            hdr = conn.recv(2)
            if len(hdr) < 2:
                return
            length = struct.unpack("!H", hdr)[0]
            data = b""
            while len(data) < length:
                chunk = conn.recv(length - len(data))
                if not chunk:
                    break
                data += chunk
            resp = resolve_query(data, upstreams)
            if resp:
                conn.sendall(struct.pack("!H", len(resp)) + resp)
        except OSError:
            pass
        finally:
            conn.close()

    while True:
        conn, _ = srv.accept()
        threading.Thread(target=handle, args=(conn,), daemon=True).start()


def main():
    upstreams = load_upstreams()
    threading.Thread(target=serve_tcp, args=(upstreams,), daemon=True).start()
    serve_udp(upstreams)


if __name__ == "__main__":
    main()
