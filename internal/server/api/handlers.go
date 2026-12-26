package api

import (
	"github.com/tinelese/wivre/internal/log"
)

var logger *log.Logger

func initLogger(l *log.Logger) {
	logger = l.WithName("api")
}
