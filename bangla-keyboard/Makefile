# Engine tests run anywhere with a C compiler: `make test`. The Windows app is built by build.ps1.
CC ?= cc
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Werror

test: build/engine_test
	./build/engine_test tests/vectors.txt

build/engine_test: tests/engine_test.c src/engine.c src/engine.h
	mkdir -p build
	$(CC) $(CFLAGS) -o $@ tests/engine_test.c src/engine.c

clean:
	rm -rf build

.PHONY: test clean
