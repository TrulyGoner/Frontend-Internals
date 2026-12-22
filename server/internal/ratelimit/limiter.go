package ratelimit

import (
	"sync"
	"time"

	"golang.org/x/time/rate"
)

type entry struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

type Limiter struct {
	mu      sync.Mutex
	clients map[string]*entry
	limit   rate.Limit
	burst   int
	stop    chan struct{}
}

func New(requestsPerMin, burst int) *Limiter {
	if requestsPerMin <= 0 {
		requestsPerMin = 20
	}
	if burst <= 0 {
		burst = 10
	}
	l := &Limiter{
		clients: make(map[string]*entry),
		limit:   rate.Every(time.Minute / time.Duration(requestsPerMin)),
		burst:   burst,
		stop:    make(chan struct{}),
	}
	go l.cleanupLoop()
	return l
}

func (l *Limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := time.Now()
	e, ok := l.clients[key]
	if !ok {
		e = &entry{limiter: rate.NewLimiter(l.limit, l.burst), lastSeen: now}
		l.clients[key] = e
	} else {
		e.lastSeen = now
	}
	return e.limiter.Allow()
}

func (l *Limiter) Close() {
	select {
	case <-l.stop:
	default:
		close(l.stop)
	}
}

func (l *Limiter) cleanupLoop() {
	ticker := time.NewTicker(3 * time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-l.stop:
			return
		case now := <-ticker.C:
			l.mu.Lock()
			for k, e := range l.clients {
				if now.Sub(e.lastSeen) > 5*time.Minute {
					delete(l.clients, k)
				}
			}
			l.mu.Unlock()
		}
	}
}
