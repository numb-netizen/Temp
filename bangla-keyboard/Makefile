# Engine and typing tests run anywhere with a C compiler: `make test`. The Windows app: build.ps1.
CC ?= cc
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Werror

test: build/engine_test build/typing_test
	./build/engine_test tests/vectors.txt
	./build/typing_test tests/e2e-cases.txt

build/engine_test: tests/engine_test.c src/engine.c src/engine.h
	mkdir -p build
	$(CC) $(CFLAGS) -o $@ tests/engine_test.c src/engine.c

build/typing_test: tests/typing_test.c src/typing.c src/typing.h src/engine.c src/engine.h
	mkdir -p build
	$(CC) $(CFLAGS) -o $@ tests/typing_test.c src/typing.c src/engine.c

clean:
	rm -rf build

.PHONY: test clean
