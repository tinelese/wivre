package biz

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"image/png"
	"math"
	"net/http"
	"strings"

	"github.com/samber/lo"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

// Probes use one fixed input and the saved model. Only the channel's
// transformer can supply a destination or credentials.
func newOperationProbe(kind, model string) *llm.Request {
	if strings.TrimSpace(model) == "" {
		return nil
	}
	req := &llm.Request{Model: model, Stream: lo.ToPtr(false)}
	switch kind {
	case "embeddings":
		req.RequestType, req.APIFormat = llm.RequestTypeEmbedding, llm.APIFormatOpenAIEmbedding
		req.Embedding = &llm.EmbeddingRequest{Input: llm.EmbeddingInput{String: "Hi"}, EncodingFormat: "float"}
	case "moderations":
		req.RequestType, req.APIFormat = llm.RequestTypeModeration, llm.APIFormatOpenAIModeration
		req.Moderation = &llm.ModerationRequest{Input: llm.ModerationInput{String: "Hi"}}
	case "image_variation":
		// Reuse the square PNG fixture without sending an edit prompt.
		req = newToolProbe("image_edit", model)
		if req == nil || req.Image == nil {
			return nil
		}
		req.APIFormat = llm.APIFormatOpenAIImageVariation
		req.Image.Prompt = ""
		req.Image.Size = "256x256"
		req.Image.ResponseFormat = "b64_json"
	case "audio_speech":
		req.RequestType, req.APIFormat = llm.RequestTypeSpeech, llm.APIFormatOpenAISpeech
		req.Speech = &llm.SpeechRequest{Input: "Hi", Voice: "alloy", ResponseFormat: "wav"}
	case "audio_transcriptions":
		req.RequestType, req.APIFormat = llm.RequestTypeTranscription, llm.APIFormatOpenAITranscription
		req.Transcription = &llm.TranscriptionRequest{File: probeSilentWAV(), FileName: "silence.wav", ResponseFormat: "verbose_json"}
	case "audio_translations":
		req.RequestType, req.APIFormat = llm.RequestTypeTranslation, llm.APIFormatOpenAITranslation
		req.Translation = &llm.TranslationRequest{File: probeSilentWAV(), FileName: "silence.wav", ResponseFormat: "verbose_json"}
	case "video":
		req.RequestType, req.APIFormat = llm.RequestTypeVideo, llm.APIFormatOpenAIVideo
		req.Video = &llm.VideoRequest{
			Model: model, Duration: lo.ToPtr("4"), Size: "1280x720",
			Content: []llm.VideoContent{{Type: "text", Text: "A blue dot moves right on a white background."}},
		}
	case "decisions":
		req.RequestType, req.APIFormat = llm.RequestTypeDecisions, llm.APIFormatOpenAIDecisions
		req.Decisions, _ = json.Marshal(map[string]any{
			"model": model, "input": "Hi",
			"questions": []map[string]string{{"type": "predicate", "instructions": "Is this a greeting?"}},
		})
	default:
		return nil
	}
	return req
}

func operationProbeResponseLimit(kind string) int64 {
	switch kind {
	case "search", "alpha_search", "image_generation", "image_edit":
		return 24 << 20
	case "image_variation":
		return 4 << 20
	case "audio_speech":
		return 2 << 20
	default:
		return 1 << 20
	}
}

// Some transformers fill defaults or drop provider errors. Check the raw
// envelope as well as the transformed payload before reporting support.
func validOperationResponse(kind string, answer *llm.Response, resp *httpclient.Response) (bool, string) {
	switch kind {
	case "embeddings", "moderations", "image_variation", "audio_speech", "audio_transcriptions", "audio_translations", "video", "decisions":
	default:
		return false, "unsupported"
	}
	if answer == nil || answer.Error != nil || resp == nil || resp.StatusCode < 200 || resp.StatusCode >= 300 ||
		len(resp.Body) == 0 || int64(len(resp.Body)) > operationProbeResponseLimit(kind) {
		return false, "unexpected"
	}
	if resp.Request != nil && resp.Request.APIFormat != "" && resp.Request.APIFormat != "openai/"+kind {
		return false, "unexpected"
	}
	if kind != "video" && resp.StatusCode == http.StatusAccepted {
		return false, "unexpected"
	}
	if kind == "audio_speech" {
		if answer.Speech != nil && bytes.Equal(answer.Speech.Audio, resp.Body) && validProbeSpeechWAV(resp.Body) {
			return true, ""
		}
		return false, "unexpected"
	}

	var envelope struct {
		ID, Object, Status string
		Error, Choices     *json.RawMessage
	}
	if json.Unmarshal(resp.Body, &envelope) != nil || envelope.Error != nil || envelope.Choices != nil {
		return false, "unexpected"
	}
	if kind == "video" {
		// The transformer defaults a missing status to queued. Require the
		// actual video job on the wire. No polling or result download.
		if v := answer.Video; v != nil && v.Error == nil && strings.TrimSpace(v.ID) != "" &&
			v.ID == envelope.ID && envelope.Object == "video" {
			switch envelope.Status {
			case "queued", "in_progress", "completed":
				return false, "accepted"
			}
		}
		return false, "unexpected"
	}
	switch envelope.Status {
	case "", "success", "succeeded", "completed":
	default:
		return false, "unexpected"
	}

	valid := false
	switch kind {
	case "embeddings":
		valid = envelope.Object == "list" && validProbeEmbedding(answer.Embedding, resp.Body)
	case "moderations":
		valid = answer.Moderation != nil && len(answer.Moderation.Results) == 1 && validProbeModeration(resp.Body)
	case "image_variation":
		valid = validProbeVariation(answer.Image, resp.Request)
	case "audio_transcriptions", "audio_translations":
		// Silence may legitimately return an empty transcript. Require the
		// requested task and a duration consistent with the uploaded clip.
		var transcript struct {
			Task     string
			Duration float64
			Text     *string
		}
		task := "transcribe"
		if kind == "audio_translations" {
			task = "translate"
		}
		valid = answer.Transcription != nil && json.Unmarshal(resp.Body, &transcript) == nil &&
			transcript.Task == task && transcript.Duration >= 0.4 && transcript.Duration <= 0.6 &&
			transcript.Text != nil && *transcript.Text == answer.Transcription.Text
	case "decisions":
		var result struct {
			Answers []struct {
				Type        string
				Probability *float64
			}
		}
		if bytes.Equal(answer.Decisions, resp.Body) && json.Unmarshal(resp.Body, &result) == nil && len(result.Answers) == 1 {
			a := result.Answers[0]
			valid = a.Type == "predicate" && a.Probability != nil && *a.Probability >= 0 && *a.Probability <= 1
		}
	}
	if !valid {
		return false, "unexpected"
	}
	return true, ""
}

func validProbeEmbedding(e *llm.EmbeddingResponse, body []byte) bool {
	if e == nil || len(e.Data) != 1 || e.Data[0].Object != "embedding" || e.Data[0].Index != 0 {
		return false
	}
	// JSON null is silently decoded as zero in a []float64. Check every
	// original element and require the index to actually be present.
	item := gjson.GetBytes(body, "data.0")
	index := item.Get("index")
	values := item.Get("embedding")
	if index.Type != gjson.Number || index.Num != 0 || !values.IsArray() {
		return false
	}
	count := 0
	nonzero := false
	values.ForEach(func(_, value gjson.Result) bool {
		if value.Type != gjson.Number || math.IsNaN(value.Num) || math.IsInf(value.Num, 0) {
			return false
		}
		count++
		nonzero = nonzero || value.Num != 0
		return true
	})
	return nonzero && count == len(e.Data[0].Embedding.Embedding)
}

func validProbeModeration(body []byte) bool {
	// The unified struct's zero values cannot distinguish absent fields
	// from an actual "flagged":false or score of zero.
	var payload struct {
		Results []struct {
			Flagged    *bool
			Categories map[string]*bool
			Scores     map[string]*float64 `json:"category_scores"`
		}
	}
	if json.Unmarshal(body, &payload) != nil || len(payload.Results) != 1 {
		return false
	}
	result := payload.Results[0]
	if result.Flagged == nil || len(result.Categories) == 0 {
		return false
	}
	for category, flag := range result.Categories {
		score := result.Scores[category]
		if strings.TrimSpace(category) == "" || flag == nil || score == nil || *score < 0 || *score > 1 {
			return false
		}
	}
	return true
}

func validProbeVariation(img *llm.ImageResponse, req *httpclient.Request) bool {
	if img == nil || len(img.Data) != 1 {
		return false
	}
	// Only inline PNGs are requested. Never follow returned URLs, and
	// check dimensions before allowing the decoder to allocate pixels.
	b64 := img.Data[0].B64JSON
	if b64 == "" || int64(len(b64)) > operationProbeResponseLimit("image_variation") {
		return false
	}
	data, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || (req != nil && bytes.Contains(req.Body, data)) {
		return false
	}
	config, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width != 256 || config.Height != 256 {
		return false
	}
	_, err = png.Decode(bytes.NewReader(data))
	return err == nil
}

// Half a second of mono 16-bit PCM at 16 kHz. No recording is needed.
func probeSilentWAV() []byte {
	const samples = 8000
	b := make([]byte, 44+2*samples)
	copy(b, "RIFF")
	binary.LittleEndian.PutUint32(b[4:], uint32(len(b)-8))
	copy(b[8:], "WAVEfmt ")
	binary.LittleEndian.PutUint32(b[16:], 16)
	binary.LittleEndian.PutUint16(b[20:], 1)
	binary.LittleEndian.PutUint16(b[22:], 1)
	binary.LittleEndian.PutUint32(b[24:], 16000)
	binary.LittleEndian.PutUint32(b[28:], 32000)
	binary.LittleEndian.PutUint16(b[32:], 2)
	binary.LittleEndian.PutUint16(b[34:], 16)
	copy(b[36:], "data")
	binary.LittleEndian.PutUint32(b[40:], 2*samples)
	return b
}

func validProbeSpeechWAV(b []byte) bool {
	if len(b) < 44 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return false
	}
	// Streaming WAV writers sometimes use an unknown size until EOF.
	if n := binary.LittleEndian.Uint32(b[4:]); n != math.MaxUint32 && n != uint32(len(b)-8) {
		return false
	}
	var frame int
	for b = b[12:]; len(b) >= 8; {
		tag := string(b[:4])
		size := binary.LittleEndian.Uint32(b[4:])
		b = b[8:]
		if tag == "data" && size == math.MaxUint32 {
			size = uint32(len(b))
		}
		if size > uint32(len(b)) {
			return false
		}
		chunk := b[:size]
		switch tag {
		case "fmt ":
			if size < 16 || binary.LittleEndian.Uint16(chunk) != 1 || binary.LittleEndian.Uint16(chunk[14:]) != 16 {
				return false
			}
			frame = 2 * int(binary.LittleEndian.Uint16(chunk[2:]))
			rate := binary.LittleEndian.Uint32(chunk[4:])
			if (frame != 2 && frame != 4) || rate < 8000 || rate > 192000 ||
				int(binary.LittleEndian.Uint16(chunk[12:])) != frame || binary.LittleEndian.Uint32(chunk[8:]) != rate*uint32(frame) {
				return false
			}
		case "data":
			return frame > 0 && len(chunk) >= 128*frame && len(chunk)%frame == 0 && bytes.Count(chunk, []byte{0}) < len(chunk)
		}
		padded := int(size) + int(size%2)
		if padded > len(b) {
			return false
		}
		b = b[padded:]
	}
	return false
}
