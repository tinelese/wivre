package main

import (
	"fmt"
	"github.com/google/uuid"
	"os"
	"path/filepath"
	"testing"
)

func TestGatewayBook(t *testing.T) {
	dir := t.TempDir()
	id := uuid.NewString()
	if err := os.WriteFile(filepath.Join(dir, "gateway.json"), []byte(`["https://a.example/team/","`+id+`"]`), 0600); err != nil {
		t.Fatal(err)
	}
	book, err := readGateways(dir)
	if err != nil || book.identity("https://a.example/team/") != id {
		t.Fatal(book, err)
	}
	for i := range 9 {
		book = book.update(fmt.Sprintf("https://example.org/%d/", i), uuid.NewString())
	}
	if len(book) != 8 || book[0].Address != "https://example.org/8/" {
		t.Fatal(book)
	}
	old := book[0]
	book = book.update(old.Address, id)
	if len(book) != 8 || book.identity(old.Address) != id {
		t.Fatal(book)
	}
	if err := book.save(dir); err != nil {
		t.Fatal(err)
	}
	saved, err := readGateways(dir)
	if err != nil || len(saved) != 8 || saved[0] != book[0] {
		t.Fatal(saved, err)
	}
	for _, e := range saved {
		book = book.update(e.Address, "")
	}
	if err := book.save(dir); err != nil {
		t.Fatal(err)
	}
	if got, err := readGateways(dir); err != nil || len(got) != 0 {
		t.Fatal("forgotten profile returned", got, err)
	}
}
