package og

import (
	"bytes"
	"container/list"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"strings"
	"sync"

	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/math/fixed"
	"golang.org/x/sync/singleflight"

	"frontend-internals-sandbox/contracts"
	"frontend-internals-sandbox/server/assets/fonts"
	"frontend-internals-sandbox/server/internal/store"
	"frontend-internals-sandbox/server/internal/validate"
)

const (
	cardW      = 1200
	cardH      = 630
	maxCached  = 128
)

var (
	colBG      = color.RGBA{R: 11, G: 16, B: 22, A: 255}
	colSurface = color.RGBA{R: 18, G: 25, B: 35, A: 255}
	colBorder  = color.RGBA{R: 35, G: 48, B: 65, A: 255}
	colAccent  = color.RGBA{R: 56, G: 189, B: 248, A: 255}
	colTeal    = color.RGBA{R: 45, G: 212, B: 191, A: 255}
	colText    = color.RGBA{R: 230, G: 237, B: 245, A: 255}
	colMuted   = color.RGBA{R: 143, G: 161, B: 181, A: 255}
	colDarkInk = color.RGBA{R: 6, G: 16, B: 24, A: 255}
)

type cacheItem struct {
	key  string
	data []byte
}

type Renderer struct {
	reg   *contracts.Registry
	ttf   *opentype.Font
	group singleflight.Group

	mu    sync.Mutex
	cache map[string]*list.Element
	lru   *list.List
}

func NewRenderer(reg *contracts.Registry) (*Renderer, error) {
	parsed, err := opentype.Parse(fonts.InterTTF)
	if err != nil {
		return nil, fmt.Errorf("parse embedded Inter.ttf: %w", err)
	}
	return &Renderer{
		reg:   reg,
		ttf:   parsed,
		cache: make(map[string]*list.Element, maxCached),
		lru:   list.New(),
	}, nil
}

func (r *Renderer) RenderSnapshotPNG(snap store.Snapshot, lang string) ([]byte, error) {
	lang = validate.NormalizeLang(lang, snap.Lang)
	cacheKey := snap.ID + ":" + lang

	if hit := r.getCached(cacheKey); hit != nil {
		return hit, nil
	}

	val, err, _ := r.group.Do(cacheKey, func() (any, error) {
		if hit := r.getCached(cacheKey); hit != nil {
			return hit, nil
		}
		pngBytes, err := r.drawCard(snap, lang)
		if err != nil {
			return nil, err
		}
		r.putCached(cacheKey, pngBytes)
		return pngBytes, nil
	})
	if err != nil {
		return nil, err
	}
	return val.([]byte), nil
}

func (r *Renderer) BuildCardText(snap store.Snapshot, lang string) (title, subtitle, badges string) {
	lang = validate.NormalizeLang(lang, snap.Lang)
	spec, ok := r.reg.Get(snap.ModuleID)
	if !ok {
		return "Frontend Internals Sandbox", "", ""
	}
	title = spec.Title.For(lang)

	if snap.Mode == "code" {
		var ci validate.CodeInput
		if json.Unmarshal([]byte(snap.PayloadJSON), &ci) == nil {
			lineCount := strings.Count(ci.Code, "\n") + 1
			subtitle = "Code snippet"
			stepLbl := "step"
			linesLbl := "lines"
			if lang != "en" {
				subtitle = "Фрагмент кода"
				stepLbl = "шаг"
				linesLbl = pluralRU(lineCount, "строка", "строки", "строк")
			}
			if ci.FrameBudgetMs > 0 {
				badges = fmt.Sprintf(
					"code  |  frame: %dms  |  %d %s  |  %s #%d",
					ci.FrameBudgetMs, lineCount, linesLbl, stepLbl, snap.StepIndex+1,
				)
			} else {
				badges = fmt.Sprintf(
					"code  |  %d %s  |  %s #%d",
					lineCount, linesLbl, stepLbl, snap.StepIndex+1,
				)
			}
		} else {
			subtitle = spec.Description.For(lang)
		}
		return title, subtitle, badges
	}

	var in validate.QueryCacheInput
	if snap.ModuleID == "query-cache" && json.Unmarshal([]byte(snap.PayloadJSON), &in) == nil {
		if in.PresetID != "" {
			if pt, exists := spec.PresetTitles[in.PresetID]; exists {
				subtitle = pt.For(lang)
			}
		}
		if subtitle == "" {
			subtitle = spec.Description.For(lang)
		}
		stepLbl := "шаг"
		eventsLbl := pluralRU(len(in.Events), "событие", "события", "событий")
		if lang == "en" {
			stepLbl = "step"
			eventsLbl = "events"
			if len(in.Events) == 1 {
				eventsLbl = "event"
			}
		}
		staleStr := fmt.Sprintf("%dms", in.StaleTimeMs)
		if in.InfiniteStale {
			staleStr = "Infinity"
		}
		badges = fmt.Sprintf(
			"staleTime: %s  |  gcTime: %dms  |  %d %s  |  %s #%d",
			staleStr, in.GcTimeMs, len(in.Events), eventsLbl, stepLbl, snap.StepIndex+1,
		)
	} else if snap.ModuleID == "event-loop" {
		var el validate.EventLoopInput
		if json.Unmarshal([]byte(snap.PayloadJSON), &el) == nil {
			if el.PresetID != "" {
				if pt, exists := spec.PresetTitles[el.PresetID]; exists {
					subtitle = pt.For(lang)
				}
			}
			if subtitle == "" {
				subtitle = spec.Description.For(lang)
			}
			stepLbl := "шаг"
			tasksLbl := pluralRU(len(el.Tasks), "задача", "задачи", "задач")
			if lang == "en" {
				stepLbl = "step"
				tasksLbl = "tasks"
				if len(el.Tasks) == 1 {
					tasksLbl = "task"
				}
			}
			badges = fmt.Sprintf(
				"frame: %dms  |  %d %s  |  %s #%d",
				el.FrameBudgetMs, len(el.Tasks), tasksLbl, stepLbl, snap.StepIndex+1,
			)
		} else {
			subtitle = spec.Description.For(lang)
		}
	} else if snap.ModuleID == "react-rendering" {
		var rr validate.ReactRenderingInput
		if json.Unmarshal([]byte(snap.PayloadJSON), &rr) == nil {
			if rr.PresetID != "" {
				if pt, exists := spec.PresetTitles[rr.PresetID]; exists {
					subtitle = pt.For(lang)
				}
			}
			if subtitle == "" {
				subtitle = spec.Description.For(lang)
			}
			stepLbl := "шаг"
			if lang == "en" {
				stepLbl = "step"
			}
			badges = fmt.Sprintf(
				"scenario: %s  |  memo: %v  |  %s #%d",
				rr.Scenario, rr.UseMemo, stepLbl, snap.StepIndex+1,
			)
		} else {
			subtitle = spec.Description.For(lang)
		}
	} else {
		var ss validate.SimpleScenarioInput
		if json.Unmarshal([]byte(snap.PayloadJSON), &ss) == nil {
			if ss.PresetID != "" {
				if pt, exists := spec.PresetTitles[ss.PresetID]; exists {
					subtitle = pt.For(lang)
				}
			}
			if subtitle == "" {
				subtitle = spec.Description.For(lang)
			}
			stepLbl := "шаг"
			if lang == "en" {
				stepLbl = "step"
			}
			badges = fmt.Sprintf("scenario: %s  |  %s #%d", ss.Scenario, stepLbl, snap.StepIndex+1)
		} else {
			subtitle = spec.Description.For(lang)
		}
	}
	return title, subtitle, badges
}

func (r *Renderer) drawCard(snap store.Snapshot, lang string) ([]byte, error) {
	img := image.NewRGBA(image.Rect(0, 0, cardW, cardH))
	draw.Draw(img, img.Bounds(), &image.Uniform{colBG}, image.Point{}, draw.Src)

	// Top accent bar.
	draw.Draw(img, image.Rect(0, 0, cardW, 8), &image.Uniform{colAccent}, image.Point{}, draw.Src)

	// Inner card frame.
	fillRectBorder(img, image.Rect(56, 56, cardW-56, cardH-56), colSurface, colBorder, 2)

	// Brand badge ("FI").
	draw.Draw(img, image.Rect(98, 98, 152, 152), &image.Uniform{colTeal}, image.Point{}, draw.Src)

	badgeFace, err := r.newFace(22)
	if err != nil {
		return nil, err
	}
	defer badgeFace.Close()
	titleFace, err := r.newFace(46)
	if err != nil {
		return nil, err
	}
	defer titleFace.Close()
	subFace, err := r.newFace(28)
	if err != nil {
		return nil, err
	}
	defer subFace.Close()
	metaFace, err := r.newFace(20)
	if err != nil {
		return nil, err
	}
	defer metaFace.Close()

	badgeW := font.MeasureString(badgeFace, "FI").Ceil()
	drawText(img, badgeFace, colDarkInk, 98+(54-badgeW)/2, 133, "FI")
	drawText(img, metaFace, colAccent, 174, 133, "FRONTEND INTERNALS SANDBOX")

	moduleLabel := "module: " + snap.ModuleID
	drawText(img, metaFace, colMuted, 98, 210, moduleLabel)

	title, subtitle, metaLine := r.BuildCardText(snap, lang)

	y := 272
	for _, line := range wrapLines(titleFace, title, cardW-200, 2) {
		drawText(img, titleFace, colText, 98, y, line)
		y += 58
	}

	y += 14
	for _, line := range wrapLines(subFace, subtitle, cardW-200, 2) {
		drawText(img, subFace, colMuted, 98, y, line)
		y += 38
	}

	// Bottom verified metrics pill bar.
	draw.Draw(img, image.Rect(98, cardH-152, cardW-98, cardH-96), &image.Uniform{colBG}, image.Point{}, draw.Src)
	drawRectBorder(img, image.Rect(98, cardH-152, cardW-98, cardH-96), colBorder, 1)
	if metaLine != "" {
		drawText(img, metaFace, colTeal, 120, cardH-117, metaLine)
	}

	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func pluralRU(n int, one, few, many string) string {
	mod100 := n % 100
	mod10 := n % 10
	if mod100 >= 11 && mod100 <= 14 {
		return many
	}
	if mod10 == 1 {
		return one
	}
	if mod10 >= 2 && mod10 <= 4 {
		return few
	}
	return many
}

func (r *Renderer) newFace(size float64) (font.Face, error) {
	return opentype.NewFace(r.ttf, &opentype.FaceOptions{
		Size:    size,
		DPI:     72,
		Hinting: font.HintingFull,
	})
}

func drawText(dst *image.RGBA, face font.Face, col color.Color, x, y int, text string) {
	d := font.Drawer{
		Dst:  dst,
		Src:  image.NewUniform(col),
		Face: face,
		Dot:  fixed.P(x, y),
	}
	d.DrawString(text)
}

func wrapLines(face font.Face, text string, maxWidthPx int, maxLines int) []string {
	words := strings.Fields(text)
	if len(words) == 0 {
		return nil
	}
	var lines []string
	cur := words[0]
	for i := 1; i < len(words); i++ {
		w := words[i]
		cand := cur + " " + w
		if font.MeasureString(face, cand).Ceil() <= maxWidthPx {
			cur = cand
			continue
		}
		if len(lines) == maxLines-1 {
			cur = truncateLine(face, cand, maxWidthPx)
			break
		}
		lines = append(lines, cur)
		cur = w
	}
	if len(lines) < maxLines {
		lines = append(lines, truncateLine(face, cur, maxWidthPx))
	}
	return lines
}

func truncateLine(face font.Face, s string, maxWidthPx int) string {
	if font.MeasureString(face, s).Ceil() <= maxWidthPx {
		return s
	}
	runes := []rune(s)
	for len(runes) > 1 {
		runes = runes[:len(runes)-1]
		cand := string(runes) + "..."
		if font.MeasureString(face, cand).Ceil() <= maxWidthPx {
			return cand
		}
	}
	return "..."
}

func fillRectBorder(img *image.RGBA, rect image.Rectangle, fill, border color.Color, width int) {
	draw.Draw(img, rect, &image.Uniform{fill}, image.Point{}, draw.Src)
	drawRectBorder(img, rect, border, width)
}

func drawRectBorder(img *image.RGBA, r image.Rectangle, border color.Color, w int) {
	u := &image.Uniform{border}
	draw.Draw(img, image.Rect(r.Min.X, r.Min.Y, r.Max.X, r.Min.Y+w), u, image.Point{}, draw.Src)
	draw.Draw(img, image.Rect(r.Min.X, r.Max.Y-w, r.Max.X, r.Max.Y), u, image.Point{}, draw.Src)
	draw.Draw(img, image.Rect(r.Min.X, r.Min.Y, r.Min.X+w, r.Max.Y), u, image.Point{}, draw.Src)
	draw.Draw(img, image.Rect(r.Max.X-w, r.Min.Y, r.Max.X, r.Max.Y), u, image.Point{}, draw.Src)
}

func (r *Renderer) getCached(key string) []byte {
	r.mu.Lock()
	defer r.mu.Unlock()
	if el, ok := r.cache[key]; ok {
		r.lru.MoveToFront(el)
		return el.Value.(*cacheItem).data
	}
	return nil
}

func (r *Renderer) putCached(key string, data []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if el, ok := r.cache[key]; ok {
		r.lru.MoveToFront(el)
		el.Value.(*cacheItem).data = data
		return
	}
	el := r.lru.PushFront(&cacheItem{key: key, data: data})
	r.cache[key] = el
	if r.lru.Len() > maxCached {
		back := r.lru.Back()
		if back != nil {
			r.lru.Remove(back)
			delete(r.cache, back.Value.(*cacheItem).key)
		}
	}
}
