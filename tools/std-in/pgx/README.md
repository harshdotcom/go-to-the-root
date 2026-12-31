This is not pgx. It is a small stand-in with the same import path, used only by tools/verify.mjs.

The database lessons import `github.com/jackc/pgx/v5/stdlib`. The machine that checked the course could
not download Go modules, so the examples ran through this driver instead: about 300 lines that speak
PostgreSQL's own protocol to a real PostgreSQL 16. Do not use it in a program. With the real driver
installed, delete this folder and the `replace` line in tools/verify.mjs.
