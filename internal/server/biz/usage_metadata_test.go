package biz

import (
	"github.com/stretchr/testify/require"
	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/ent/usagelog"
	"testing"
)

func TestUsageMetadataCountsKnownPricesInScope(t *testing.T) {
	client := enttest.NewEntClient(t, "sqlite3", "file:metadata-prices?mode=memory&_fk=0")
	t.Cleanup(func() { _ = client.Close() })
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	check := func(total, priced int, want float64) {
		t.Helper()
		result, err := aggregateUsageMetadata(ctx, client.UsageLog.Query().Where(usagelog.ProjectIDEQ(1)))
		require.NoError(t, err)
		require.Equal(t, total, result.UsageRecords)
		require.Equal(t, priced, result.PricedRecords)
		require.InDelta(t, want, result.TotalCost.InexactFloat64(), 1e-7)
	}
	add := func(project, id int, cost *float64) {
		client.UsageLog.Create().SetProjectID(project).SetRequestID(id).SetModelID("unit-price").
			SetTotalTokens(3).SetNillableTotalCost(cost).SaveX(ctx)
	}
	check(0, 0, 0)
	zero, paid := 0.0, 2.50
	add(2, 1, &paid)
	add(1, 2, nil)
	check(1, 0, 0)
	add(1, 3, &zero)
	check(2, 1, 0)
	add(1, 4, &paid)
	check(3, 2, paid)
}
