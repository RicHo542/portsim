// Package issuerhttp holds the small HTTP helper shared by issuer-file
// providers. It has no knowledge of any particular issuer.
package issuerhttp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// UserAgent identifies Portsim politely to issuer sites.
const UserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36 Portsim/1.0"

const maxBody = 64 << 20

func NewClient() *http.Client {
	return &http.Client{Timeout: 30 * time.Second}
}

func Get(ctx context.Context, client *http.Client, rawURL string, params url.Values, headers map[string]string) ([]byte, int, error) {
	if client == nil {
		client = NewClient()
	}
	u := rawURL
	if len(params) > 0 {
		u += "?" + params.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", UserAgent)
	req.Header.Set("Accept", "application/json, text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/html, */*;q=0.8")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	return do(client, req)
}

func PostJSON(ctx context.Context, client *http.Client, rawURL string, payload any, headers map[string]string) ([]byte, int, error) {
	if client == nil {
		client = NewClient()
	}
	var body io.Reader
	if payload != nil {
		buf, err := json.Marshal(payload)
		if err != nil {
			return nil, 0, err
		}
		body = bytes.NewReader(buf)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, rawURL, body)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", UserAgent)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, */*;q=0.8")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	return do(client, req)
}

func do(client *http.Client, req *http.Request) ([]byte, int, error) {
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return nil, resp.StatusCode, err
	}
	return body, resp.StatusCode, nil
}

func DescribeStatus(status int, body []byte) string {
	ct := strings.TrimSpace(strings.SplitN(http.DetectContentType(body), ";", 2)[0])
	return fmt.Sprintf("HTTP %d (%s, %d bytes)", status, ct, len(body))
}

// JSONNumber decodes a JSON number without losing precision.
func DecodeJSON(body []byte) (any, error) {
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil, err
	}
	return v, nil
}
