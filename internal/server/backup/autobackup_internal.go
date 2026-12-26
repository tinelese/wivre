package backup

import (
	"context"

	"github.com/tinelese/wivre/internal/authz"
)

func (svc *BackupService) runBackupPeriodically(ctx context.Context) {
	ctx = authz.WithSystemBypass(ctx, "run-auto-backup")
	svc.triggerAutoBackup(ctx)
}
