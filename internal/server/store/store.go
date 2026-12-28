// Package store keeps gpu-server's own data in one SQLite file.
//
// 여기에 두는 것은 사람이 등록한 값(노드)과 마지막 수집 결과뿐이다.
// 사용률·온도 같은 시계열은 저장하지 않는다.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	_ "modernc.org/sqlite" // cgo 없는 SQLite 드라이버
)

var ErrNotFound = errors.New("등록되지 않은 노드입니다")
var ErrExists = errors.New("이미 등록된 노드입니다")

// Node is a GPU node someone registered.
type Node struct {
	Name string
	// Target 은 "local"(서버와 같은 장비) 또는 ssh 에 넘기는 대상(~/.ssh/config 의 Host 별칭, user@host).
	Target string
	// Command 는 노드에서 실행할 gpu-manager 명령. 예: "gpu-manager", "sudo -n /usr/local/bin/gpu-manager".
	Command   string
	Site      string
	CreatedAt time.Time
}

// Snapshot is the outcome of the latest collection for one node.
type Snapshot struct {
	Node        string
	AttemptedAt time.Time
	DurationMS  int64
	// OK 가 false 면 Report 는 비어 있고 Stage/Error 에 실패 지점이 있다.
	OK     bool
	Stage  string
	Error  string
	Report []byte // inventory.Report JSON
	// LastOKAt 은 마지막으로 성공한 시각. 한 번도 성공하지 못했으면 zero.
	LastOKAt time.Time
}

type Store struct{ db *sql.DB }

// migrations 는 순서대로 한 번씩만 적용된다. 이미 배포된 항목은 고치지 말고 뒤에 추가한다.
var migrations = []string{
	`CREATE TABLE nodes (
		name       TEXT PRIMARY KEY,
		target     TEXT NOT NULL,
		command    TEXT NOT NULL,
		site       TEXT NOT NULL DEFAULT '',
		created_at INTEGER NOT NULL
	);
	CREATE TABLE snapshots (
		node         TEXT PRIMARY KEY REFERENCES nodes(name) ON DELETE CASCADE,
		attempted_at INTEGER NOT NULL,
		duration_ms  INTEGER NOT NULL,
		ok           INTEGER NOT NULL,
		stage        TEXT NOT NULL DEFAULT '',
		error        TEXT NOT NULL DEFAULT '',
		report       BLOB,
		last_ok_at   INTEGER NOT NULL DEFAULT 0
	);`,
}

// Open opens (and creates or upgrades) the database at path.
func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
	if err != nil {
		return nil, err
	}
	// SQLite 는 쓰기가 하나씩만 된다. 연결을 하나로 두면 잠금 오류가 나지 않는다.
	db.SetMaxOpenConns(1)
	s := &Store{db: db}
	if err := s.migrate(); err != nil {
		db.Close()
		return nil, fmt.Errorf("DB 준비 실패 (%s): %w", path, err)
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) migrate() error {
	var version int
	if err := s.db.QueryRow(`PRAGMA user_version`).Scan(&version); err != nil {
		return err
	}
	if version > len(migrations) {
		return fmt.Errorf("DB 가 이 프로그램보다 새 버전입니다 (DB %d, 프로그램 %d)", version, len(migrations))
	}
	for i := version; i < len(migrations); i++ {
		tx, err := s.db.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(migrations[i]); err != nil {
			tx.Rollback()
			return fmt.Errorf("스키마 %d 적용: %w", i+1, err)
		}
		if _, err := tx.Exec(fmt.Sprintf(`PRAGMA user_version = %d`, i+1)); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) CreateNode(ctx context.Context, n Node) error {
	res, err := s.db.ExecContext(ctx,
		`INSERT INTO nodes (name, target, command, site, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(name) DO NOTHING`,
		n.Name, n.Target, n.Command, n.Site, n.CreatedAt.Unix())
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return ErrExists
	}
	return nil
}

func (s *Store) DeleteNode(ctx context.Context, name string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM nodes WHERE name = ?`, name)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) Node(ctx context.Context, name string) (Node, error) {
	row := s.db.QueryRowContext(ctx, `SELECT name, target, command, site, created_at FROM nodes WHERE name = ?`, name)
	n, err := scanNode(row)
	if errors.Is(err, sql.ErrNoRows) {
		return n, ErrNotFound
	}
	return n, err
}

func (s *Store) Nodes(ctx context.Context) ([]Node, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT name, target, command, site, created_at FROM nodes ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Node
	for rows.Next() {
		n, err := scanNode(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

type scanner interface{ Scan(dest ...any) error }

func scanNode(row scanner) (Node, error) {
	var n Node
	var created int64
	err := row.Scan(&n.Name, &n.Target, &n.Command, &n.Site, &created)
	n.CreatedAt = time.Unix(created, 0)
	return n, err
}

// SaveSnapshot records a collection attempt. 실패한 시도는 이전에 성공한 Report 와 LastOKAt 을 지우지 않는다.
func (s *Store) SaveSnapshot(ctx context.Context, snap Snapshot) error {
	at := snap.AttemptedAt.Unix()
	if snap.OK {
		_, err := s.db.ExecContext(ctx, `
			INSERT INTO snapshots (node, attempted_at, duration_ms, ok, stage, error, report, last_ok_at)
			VALUES (?, ?, ?, 1, '', '', ?, ?)
			ON CONFLICT(node) DO UPDATE SET attempted_at = excluded.attempted_at, duration_ms = excluded.duration_ms,
				ok = 1, stage = '', error = '', report = excluded.report, last_ok_at = excluded.last_ok_at`,
			snap.Node, at, snap.DurationMS, snap.Report, at)
		return err
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO snapshots (node, attempted_at, duration_ms, ok, stage, error)
		VALUES (?, ?, ?, 0, ?, ?)
		ON CONFLICT(node) DO UPDATE SET attempted_at = excluded.attempted_at, duration_ms = excluded.duration_ms,
			ok = 0, stage = excluded.stage, error = excluded.error`,
		snap.Node, at, snap.DurationMS, snap.Stage, snap.Error)
	return err
}

// Snapshot returns the latest attempt for a node. 아직 수집한 적이 없으면 found=false.
func (s *Store) Snapshot(ctx context.Context, node string) (snap Snapshot, found bool, err error) {
	var at, lastOK int64
	err = s.db.QueryRowContext(ctx,
		`SELECT node, attempted_at, duration_ms, ok, stage, error, report, last_ok_at FROM snapshots WHERE node = ?`, node).
		Scan(&snap.Node, &at, &snap.DurationMS, &snap.OK, &snap.Stage, &snap.Error, &snap.Report, &lastOK)
	if errors.Is(err, sql.ErrNoRows) {
		return snap, false, nil
	}
	if err != nil {
		return snap, false, err
	}
	snap.AttemptedAt = time.Unix(at, 0)
	if lastOK > 0 {
		snap.LastOKAt = time.Unix(lastOK, 0)
	}
	return snap, true, nil
}
