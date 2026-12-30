package gql

import (
	"context"

	"github.com/99designs/gqlgen/graphql"
)

func channelSettingsSelected(ctx context.Context) bool {
	field := graphql.GetFieldContext(ctx)
	if field == nil || field.Parent == nil {
		return false
	}
	for _, sibling := range graphql.CollectFields(graphql.GetOperationContext(ctx), field.Parent.Field.Selections, []string{"Channel", "Node"}) {
		if sibling.Name == "settings" {
			return true
		}
	}
	return false
}
