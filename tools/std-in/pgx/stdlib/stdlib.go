// Package stdlib registers a small database/sql driver under the name "pgx".
package stdlib

import (
	"bufio"
	"bytes"
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

func init() { sql.Register("pgx", drv{}) }

type drv struct{}

type conn struct {
	nc     net.Conn
	r      *bufio.Reader
	status byte
	bad    bool
}

func (drv) Open(dsn string) (driver.Conn, error) {
	u, err := url.Parse(dsn)
	if err != nil {
		return nil, err
	}
	network, addr := "tcp", u.Host
	if s := os.Getenv("PGHOST"); strings.HasPrefix(s, "/") {
		network, addr = "unix", s+"/.s.PGSQL.5432"
	}
	nc, err := net.Dial(network, addr)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to `%s`: %w", u.Host, err)
	}
	c := &conn{nc: nc, r: bufio.NewReader(nc)}
	b := binary.BigEndian.AppendUint32(nil, 196608)
	kv := []string{"user", u.User.Username(), "database", strings.TrimPrefix(u.Path, "/"), "timezone", "UTC"}
	for k, v := range u.Query() {
		if k != "sslmode" && !strings.HasPrefix(k, "pool") {
			kv = append(kv, k, v[0])
		}
	}
	for _, s := range kv {
		b = append(append(b, s...), 0)
	}
	b = append(b, 0)
	nc.Write(append(binary.BigEndian.AppendUint32(nil, uint32(len(b)+4)), b...))
	return c, c.untilReady(nil)
}

func msg(t byte, body []byte) []byte {
	return append(binary.BigEndian.AppendUint32([]byte{t}, uint32(len(body)+4)), body...)
}

func (c *conn) read() (byte, []byte, error) {
	var h [5]byte
	if _, err := io.ReadFull(c.r, h[:]); err != nil {
		c.bad = true
		return 0, nil, err
	}
	b := make([]byte, binary.BigEndian.Uint32(h[1:])-4)
	if _, err := io.ReadFull(c.r, b); err != nil {
		c.bad = true
		return 0, nil, err
	}
	return h[0], b, nil
}

func pgErr(b []byte) error {
	e := &pgconn.PgError{}
	for _, f := range bytes.Split(b, []byte{0}) {
		if len(f) < 2 {
			continue
		}
		v := string(f[1:])
		switch f[0] {
		case 'S':
			e.Severity = v
		case 'C':
			e.Code = v
		case 'M':
			e.Message = v
		case 'D':
			e.Detail = v
		case 'H':
			e.Hint = v
		case 't':
			e.TableName = v
		case 'c':
			e.ColumnName = v
		case 'n':
			e.ConstraintName = v
		}
	}
	return e
}

func (c *conn) untilReady(on func(t byte, b []byte)) error {
	var first error
	for {
		t, b, err := c.read()
		if err != nil {
			return err
		}
		switch t {
		case 'E':
			if first == nil {
				first = pgErr(b)
			}
		case 'Z':
			c.status = b[0]
			return first
		default:
			if on != nil {
				on(t, b)
			}
		}
	}
}

func text(v driver.Value) ([]byte, bool) {
	switch x := v.(type) {
	case nil:
		return nil, false
	case []byte:
		return []byte(`\x` + hex.EncodeToString(x)), true
	case time.Time:
		return []byte(x.Format("2006-01-02 15:04:05.999999Z07:00")), true
	case bool:
		return strconv.AppendBool(nil, x), true
	}
	return fmt.Append(nil, v), true
}

type col struct {
	name string
	oid  uint32
}

type rows struct {
	cols []col
	data [][][]byte
	n    int64
}

func (c *conn) run(ctx context.Context, q string, args []driver.NamedValue) (*rows, error) {
	if c.bad {
		return nil, driver.ErrBadConn
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	stop := context.AfterFunc(ctx, func() { c.nc.SetDeadline(time.Unix(1, 0)) })
	defer stop()
	var out []byte
	simple := len(args) == 0
	if simple {
		out = msg('Q', append([]byte(q), 0))
	} else {
		out = msg('P', append(append([]byte{0}, q...), 0, 0, 0))
		b := []byte{0, 0, 0, 0}
		b = binary.BigEndian.AppendUint16(b, uint16(len(args)))
		for _, a := range args {
			t, ok := text(a.Value)
			if !ok {
				b = binary.BigEndian.AppendUint32(b, 0xffffffff)
				continue
			}
			b = append(binary.BigEndian.AppendUint32(b, uint32(len(t))), t...)
		}
		b = append(b, 0, 0)
		out = append(out, msg('B', b)...)
		out = append(out, msg('D', []byte{'P', 0})...)
		out = append(out, msg('E', []byte{0, 0, 0, 0, 0})...)
		out = append(out, msg('S', nil)...)
	}
	if _, err := c.nc.Write(out); err != nil {
		c.bad = true
		return nil, err
	}
	rs := &rows{}
	err := c.untilReady(func(t byte, b []byte) {
		switch t {
		case 'T':
			rs.cols, rs.data = nil, nil
			n := int(binary.BigEndian.Uint16(b))
			b = b[2:]
			for range n {
				i := bytes.IndexByte(b, 0)
				rs.cols = append(rs.cols, col{string(b[:i]), binary.BigEndian.Uint32(b[i+7:])})
				b = b[i+19:]
			}
		case 'D':
			n := int(binary.BigEndian.Uint16(b))
			b = b[2:]
			row := make([][]byte, n)
			for i := range n {
				l := int32(binary.BigEndian.Uint32(b))
				b = b[4:]
				if l >= 0 {
					row[i] = append([]byte{}, b[:l]...)
					b = b[l:]
				}
			}
			rs.data = append(rs.data, row)
		case 'C':
			f := strings.Fields(strings.TrimRight(string(b), "\x00"))
			rs.n, _ = strconv.ParseInt(f[len(f)-1], 10, 64)
		}
	})
	if err != nil && ctx.Err() != nil {
		c.bad = true
		c.nc.Close()
		return nil, fmt.Errorf("timeout: %w", ctx.Err())
	}
	return rs, err
}

func (r *rows) Columns() []string {
	var s []string
	for _, c := range r.cols {
		s = append(s, c.name)
	}
	return s
}
func (r *rows) Close() error { return nil }
func (r *rows) Next(d []driver.Value) error {
	if len(r.data) == 0 {
		return io.EOF
	}
	for i, b := range r.data[0] {
		if b == nil {
			d[i] = nil
			continue
		}
		s := string(b)
		var err error
		switch r.cols[i].oid {
		case 16:
			d[i] = s == "t"
		case 20, 21, 23, 26:
			d[i], err = strconv.ParseInt(s, 10, 64)
		case 700, 701:
			d[i], err = strconv.ParseFloat(s, 64)
		case 17:
			d[i], err = hex.DecodeString(s[2:])
		case 1082:
			d[i], err = time.Parse("2006-01-02", s)
		case 1114:
			d[i], err = time.Parse("2006-01-02 15:04:05.999999", s)
		case 1184:
			d[i], err = time.Parse("2006-01-02 15:04:05.999999Z07", s)
		default:
			d[i] = s
		}
		if err != nil {
			return err
		}
	}
	r.data = r.data[1:]
	return nil
}

func (c *conn) QueryContext(ctx context.Context, q string, a []driver.NamedValue) (driver.Rows, error) {
	r, err := c.run(ctx, q, a)
	if err != nil {
		return nil, err
	}
	return r, nil
}
func (c *conn) ExecContext(ctx context.Context, q string, a []driver.NamedValue) (driver.Result, error) {
	r, err := c.run(ctx, q, a)
	if err != nil {
		return nil, err
	}
	return driver.RowsAffected(r.n), nil
}
func (c *conn) Ping(ctx context.Context) error { _, err := c.run(ctx, "select 1", nil); return err }
func (c *conn) ResetSession(context.Context) error {
	if c.bad {
		return driver.ErrBadConn
	}
	return nil
}
func (c *conn) IsValid() bool { return !c.bad }
func (c *conn) Close() error {
	c.nc.Write(msg('X', nil))
	return c.nc.Close()
}
func (c *conn) Begin() (driver.Tx, error) { return c.BeginTx(context.Background(), driver.TxOptions{}) }
func (c *conn) BeginTx(ctx context.Context, o driver.TxOptions) (driver.Tx, error) {
	q := "begin"
	switch l := sql.IsolationLevel(o.Isolation); l {
	case sql.LevelDefault:
	case sql.LevelReadCommitted, sql.LevelRepeatableRead, sql.LevelSerializable:
		q += " isolation level " + strings.ToLower(l.String())
	default:
		return nil, fmt.Errorf("unsupported isolation: %v", l)
	}
	if o.ReadOnly {
		q += " read only"
	}
	if _, err := c.run(ctx, q, nil); err != nil {
		return nil, err
	}
	return tx{c}, nil
}

type tx struct{ c *conn }

func (t tx) Commit() error {
	failed := t.c.status == 'E'
	_, err := t.c.run(context.Background(), "commit", nil)
	if err == nil && failed {
		return errors.New("commit unexpectedly resulted in rollback")
	}
	return err
}
func (t tx) Rollback() error {
	_, err := t.c.run(context.Background(), "rollback", nil)
	return err
}

type stmt struct {
	c *conn
	q string
}

func (c *conn) Prepare(q string) (driver.Stmt, error) { return &stmt{c, q}, nil }
func (s *stmt) Close() error                          { return nil }
func (s *stmt) NumInput() int                         { return -1 }
func (s *stmt) Exec([]driver.Value) (driver.Result, error) {
	return nil, errors.New("use ExecContext")
}
func (s *stmt) Query([]driver.Value) (driver.Rows, error) {
	return nil, errors.New("use QueryContext")
}
func (s *stmt) ExecContext(ctx context.Context, a []driver.NamedValue) (driver.Result, error) {
	return s.c.ExecContext(ctx, s.q, a)
}
func (s *stmt) QueryContext(ctx context.Context, a []driver.NamedValue) (driver.Rows, error) {
	return s.c.QueryContext(ctx, s.q, a)
}
