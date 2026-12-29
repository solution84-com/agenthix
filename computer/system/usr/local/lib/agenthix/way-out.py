"""
The way out of a Computer that has no network card, as one on a Mac has none (mac/Sources/Computers/Machine.swift). All it can do is open lines to
the program that runs it. way-out.sh sends every connection made here, a container's too, to this one, which carries each
over a line of its own. Which addresses may be reached is decided there and not here: this Computer is its agents'.
"""
import socket
import struct
import threading
import time

HOST = 2
# By the line's port: any public address, the Site's door, and the time.
INTERNET, SITE, CLOCK = 1, 2, 3
SITE_ADDRESS = '10.77.0.1'
NAMES_FROM = ('1.1.1.1', 53)
ORIGINAL_DESTINATION = 80
# Fewer than the program lets one Computer have, so that the Site's door and the time always have a line.
places = threading.BoundedSemaphore(120)
WAIT_FOR_A_PLACE = 60


def line(port):
    s = socket.socket(socket.AF_VSOCK, socket.SOCK_STREAM)
    try:
        s.connect((HOST, port))
    except OSError:
        s.close()
        raise
    return s


def exactly(s, count):
    got = b''
    while len(got) < count:
        part = s.recv(count - len(got))
        if not part:
            raise OSError('it ended early')
        got += part
    return got


def outside(address, port):
    s = line(INTERNET)
    try:
        s.sendall(socket.inet_aton(address) + struct.pack('!H', port))
        if exactly(s, 1) != b'\0':
            raise ConnectionRefusedError(address)
    except OSError:
        s.close()
        raise
    return s


def pump(a, b):
    try:
        while part := a.recv(262144):
            b.sendall(part)
        b.shutdown(socket.SHUT_WR)
    except OSError:
        for s in (a, b):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def join(a, b):
    back = threading.Thread(target=pump, args=(a, b), daemon=True)
    back.start()
    pump(b, a)
    back.join()
    a.close()
    b.close()


def refuse(c):
    # Closed at once, so that a program is told no and does not wait.
    c.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack('ii', 1, 0))
    c.close()


def carry(c):
    try:
        port, address = struct.unpack('!2xH4s8x', c.getsockopt(socket.SOL_IP, ORIGINAL_DESTINATION, 16))
        address = socket.inet_ntoa(address)
        if address == SITE_ADDRESS:
            return join(c, line(SITE))
        if not places.acquire(timeout=WAIT_FOR_A_PLACE):
            return refuse(c)
        try:
            join(c, outside(address, port))
        finally:
            places.release()
    except OSError:
        refuse(c)


def name(answers, question, who):
    if not places.acquire(timeout=5):
        return
    try:
        with outside(*NAMES_FROM) as s:
            s.settimeout(10)
            s.sendall(struct.pack('!H', len(question)) + question)
            answers.sendto(exactly(s, struct.unpack('!H', exactly(s, 2))[0]), who)
    except OSError:
        pass
    finally:
        places.release()


def names():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind(('0.0.0.0', 5300))
    while True:
        question, who = s.recvfrom(4096)
        threading.Thread(target=name, args=(s, question, who), daemon=True).start()


def clock():
    """The kernel knows no clock there, and the machine may have slept."""
    while True:
        try:
            with line(CLOCK) as s:
                s.settimeout(5)
                now = struct.unpack('!d', exactly(s, 8))[0]
            if abs(now - time.time()) > 0.5:
                time.clock_settime(time.CLOCK_REALTIME, now)
        except OSError:
            pass
        time.sleep(10)


threading.Thread(target=clock, daemon=True).start()
threading.Thread(target=names, daemon=True).start()
door = socket.create_server(('0.0.0.0', 5301), backlog=1024)
while True:
    threading.Thread(target=carry, args=(door.accept()[0],), daemon=True).start()
