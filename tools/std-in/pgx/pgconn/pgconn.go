// Package pgconn holds the error type that lessons look at.
package pgconn

type PgError struct {
	Severity, Code, Message, Detail, Hint, TableName, ColumnName, ConstraintName string
}

func (e *PgError) Error() string {
	return e.Severity + ": " + e.Message + " (SQLSTATE " + e.Code + ")"
}

func (e *PgError) SQLState() string { return e.Code }
