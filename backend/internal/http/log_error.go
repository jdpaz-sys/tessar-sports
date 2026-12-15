package apphttp

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"

	"github.com/jackc/pgx/v5/pgconn"
)

// ErrorLogAttr conserva datos técnicos sin mensajes de drivers ni valores de entrada.
func ErrorLogAttr(err error) slog.Attr {
	var postgresErr *pgconn.PgError
	var networkErr net.Error
	switch {
	case errors.Is(err, context.Canceled):
		return slog.String("error_kind", "canceled")
	case errors.Is(err, context.DeadlineExceeded):
		return slog.String("error_kind", "deadline_exceeded")
	case errors.As(err, &postgresErr):
		return slog.Group("error", "kind", "postgres", "sqlstate", postgresErr.SQLState())
	case errors.As(err, &networkErr) && networkErr.Timeout():
		return slog.String("error_kind", "network_timeout")
	default:
		for errors.Unwrap(err) != nil {
			err = errors.Unwrap(err)
		}
		return slog.String("error_kind", fmt.Sprintf("%T", err))
	}
}
