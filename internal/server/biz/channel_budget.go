package biz

import "time"

type ChannelBudgetUsage struct {
	Used       float64
	ResetAt    time.Time
	Incomplete bool
	Exhausted  bool
}
