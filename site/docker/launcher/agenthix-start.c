/*
 * What a pod's processes start through (ADR-0241). Kubernetes keeps a pod's command, its environment and everything
 * its first process prints, and starting a process in a pod takes no environment and no folder. So:
 *
 *   agenthix-start --idle
 *     The pod's first process. It prints nothing, holds none of the pod's outputs open, and reaps what ends.
 *
 *   agenthix-start [-C <folder>] <command> [<argument> ...]
 *     Reads the process's own environment from standard input, then becomes the command, which finds the rest of
 *     standard input untouched. The input starts with a decimal length and a newline, then that many bytes of
 *     NAME=VALUE entries, each ended by a zero byte.
 *
 * It never prints a value. It ends with 97 when it can't hand over what it was given.
 */
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

#define MOST (1024 * 1024)

static void fail(const char *why) {
  fprintf(stderr, "agenthix-start: %s\n", why);
  exit(97);
}

static int idle(void) {
  int null = open("/dev/null", O_RDWR);
  if (null < 0) fail("no /dev/null");
  for (int fd = 0; fd < 3; fd++) if (dup2(null, fd) < 0) return 97;
  if (null > 2) close(null);
  sigset_t set;
  sigemptyset(&set);
  sigaddset(&set, SIGCHLD);
  sigaddset(&set, SIGTERM);
  sigaddset(&set, SIGINT);
  sigprocmask(SIG_BLOCK, &set, NULL);
  for (;;) {
    int got;
    if (sigwait(&set, &got)) continue;
    if (got != SIGCHLD) return 0;
    while (waitpid(-1, NULL, WNOHANG) > 0) {}
  }
}

/* Exactly `count` bytes, never one more: what follows is the command's. */
static void take(char *into, size_t count) {
  while (count) {
    ssize_t n = read(0, into, count);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) fail("the input ended early");
    into += n;
    count -= (size_t)n;
  }
}

static size_t length(void) {
  size_t total = 0;
  for (int digits = 0;; digits++) {
    char c;
    take(&c, 1);
    if (c == '\n' && digits) return total;
    if (c < '0' || c > '9' || digits > 7) fail("the input does not start with a length");
    total = total * 10 + (size_t)(c - '0');
    if (total > MOST) fail("the environment is too large");
  }
}

int main(int argc, char **argv) {
  if (argc == 2 && !strcmp(argv[1], "--idle")) return idle();
  int at = 1;
  const char *folder = NULL;
  if (argc > 2 && !strcmp(argv[1], "-C")) { folder = argv[2]; at = 3; }
  if (at >= argc) fail("no command");

  size_t size = length();
  char *values = malloc(size + 1);
  if (!values) fail("no memory");
  take(values, size);
  if (size && values[size - 1]) fail("the last entry has no end");
  for (char *entry = values; entry < values + size; entry += strlen(entry) + 1) {
    char *equals = strchr(entry, '=');
    if (!equals || equals == entry) fail("an entry has no name");
    if (putenv(entry)) fail("no memory");
  }
  if (folder && chdir(folder)) fail("the folder can't be opened");
  execvp(argv[at], argv + at);
  fail(errno == ENOENT ? "no such command" : "the command can't be started");
}
