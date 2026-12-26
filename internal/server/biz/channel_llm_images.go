package biz

import "github.com/tinelese/wivre/llm"

func isNativeImageFormat(format string) bool {
	return format == llm.APIFormatOpenAIImageGeneration.String() || format == llm.APIFormatOpenAIImageEdit.String()
}
