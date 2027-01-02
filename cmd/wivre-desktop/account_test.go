package main

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/ent/project"
	"github.com/tinelese/wivre/internal/ent/user"
	"github.com/tinelese/wivre/internal/ent/userproject"
	"github.com/tinelese/wivre/internal/pkg/xcache"
	"github.com/tinelese/wivre/internal/server/biz"
)

type accountHarness struct {
	ctx     context.Context
	db      *ent.Client
	system  *biz.SystemService
	account desktopAccount
}

func newAccountHarness(t *testing.T) accountHarness {
	t.Helper()
	dsn := "file:desktop_account_" + strings.NewReplacer("/", "_", " ", "_").Replace(t.Name()) + "?mode=memory&_fk=1"
	db := enttest.NewEntClient(t, "sqlite3", dsn)
	t.Cleanup(func() { _ = db.Close() })
	cache := xcache.Config{Mode: xcache.ModeMemory}
	return accountHarness{
		ctx:     authz.WithTestBypass(ent.NewContext(t.Context(), db)),
		db:      db,
		system:  biz.NewSystemService(biz.SystemServiceParams{Ent: db, CacheConfig: cache}),
		account: desktopAccount{client: db, projects: biz.NewProjectService(biz.ProjectServiceParams{Ent: db, CacheConfig: cache}), preferredLanguage: "en"},
	}
}

func (h accountHarness) initialize(t *testing.T, email, password string) {
	t.Helper()
	if err := h.system.Initialize(h.ctx, &biz.InitializeSystemParams{
		OwnerEmail: email, OwnerPassword: password, OwnerFirstName: "Owner", OwnerLastName: "User", BrandName: brandName,
	}); err != nil {
		t.Fatal(err)
	}
}

func (h accountHarness) owner(t *testing.T) *ent.User {
	t.Helper()
	return h.db.User.Query().Where(user.EmailEQ(ownerEmail)).OnlyX(h.ctx)
}

func (h accountHarness) desktopProject(t *testing.T) *ent.Project {
	t.Helper()
	return h.db.Project.Query().Where(project.NameEQ(desktopProjectName)).OnlyX(h.ctx)
}

func (h accountHarness) isMember(t *testing.T, u *ent.User, p *ent.Project) bool {
	t.Helper()
	return h.db.UserProject.Query().
		Where(userproject.UserIDEQ(u.ID), userproject.ProjectIDEQ(p.ID), userproject.IsOwnerEQ(true)).
		ExistX(h.ctx)
}

func TestEnsureFreshInstallRenamesInitialProject(t *testing.T) {
	h := newAccountHarness(t)
	h.initialize(t, ownerEmail, "fresh-secret-0123")

	if err := h.account.ensure(t.Context(), "fresh-secret-0123", true); err != nil {
		t.Fatal(err)
	}
	if n := h.db.Project.Query().CountX(h.ctx); n != 1 {
		t.Fatalf("projects = %d, want the renamed initial project only", n)
	}
	owner := h.owner(t)
	if !owner.IsOwner || biz.VerifyPassword(owner.Password, "fresh-secret-0123") != nil {
		t.Fatalf("owner = %+v", owner)
	}
	if !h.isMember(t, owner, h.desktopProject(t)) {
		t.Fatal("the desktop owner must own the desktop project")
	}
}

func TestDesktopDoesNotAdoptForeignDatabase(t *testing.T) {
	h := newAccountHarness(t)
	h.initialize(t, "me@example.com", "my-own-password")
	if err := h.account.ensure(t.Context(), "wrong-secret", false); !errors.Is(err, errInteractiveSignIn) {
		t.Fatal(err)
	}
	if h.db.User.Query().Where(user.EmailEQ(ownerEmail)).ExistX(h.ctx) {
		t.Fatal("unexpected new owner")
	}
	if h.db.Project.Query().Where(project.NameEQ(desktopProjectName)).ExistX(h.ctx) {
		t.Fatal("unexpected new project")
	}
	h.db.User.Create().SetEmail(ownerEmail).SetPassword("not-a-hash").SetStatus(user.StatusDeactivated).SaveX(h.ctx)
	h.db.Project.Create().SetName(desktopProjectName).SetStatus(project.StatusArchived).SaveX(h.ctx)
	if err := h.account.ensure(t.Context(), "wrong-secret", false); !errors.Is(err, errInteractiveSignIn) {
		t.Fatal(err)
	}
	if u := h.owner(t); u.IsOwner || u.Status != user.StatusDeactivated || u.Password != "not-a-hash" {
		t.Fatal("modified disabled account")
	}
	if h.desktopProject(t).Status != project.StatusArchived {
		t.Fatal("modified archived project")
	}
}

func TestDesktopBootstrapKeepsMatchingOwner(t *testing.T) {
	h := newAccountHarness(t)
	path := filepath.Join(t.TempDir(), "owner.secret")
	h.account.existingOnly = true
	if err := h.account.initialize(t.Context(), h.system, path); !errors.Is(err, errImportSetup) {
		t.Fatalf("import could initialize a new owner: %v", err)
	}
	h.account.existingOnly = false
	h.account.preferredLanguage = "zh"
	if err := h.account.initialize(t.Context(), h.system, path); err != nil {
		t.Fatal(err)
	}
	u := h.owner(t)
	if u.PreferLanguage != "zh" || !u.IsOwner {
		t.Fatal("initial device language or ownership missing")
	}
	if err := h.account.ensure(t.Context(), "wrong-secret", false); !errors.Is(err, errInteractiveSignIn) {
		t.Fatal(err)
	}
	if h.owner(t).Password != u.Password {
		t.Fatal("password changed")
	}
	h.account.existingOnly = true
	if err := h.account.initialize(t.Context(), h.system, path); err != nil {
		t.Fatal(err)
	}
	secret, err := ownerSecret(path, false)
	if err != nil {
		t.Fatal(err)
	}
	if err := h.account.ensure(t.Context(), secret, false); err != nil {
		t.Fatal(err)
	}
}

func TestEnsureSetsDesktopPreferredLanguage(t *testing.T) {
	h := newAccountHarness(t)
	h.account.preferredLanguage = "zh"
	h.initialize(t, ownerEmail, "fresh-secret-0123")
	if err := h.account.ensure(t.Context(), "fresh-secret-0123", true); err != nil {
		t.Fatal(err)
	}
	if got := h.owner(t).PreferLanguage; got != "zh" {
		t.Fatalf("owner language = %q, want zh", got)
	}

	h.account.preferredLanguage = "en"
	if err := h.account.ensure(t.Context(), "fresh-secret-0123", false); err != nil {
		t.Fatal(err)
	}
	if got := h.owner(t).PreferLanguage; got != "zh" {
		t.Fatalf("reopening changed the existing account preference to %q", got)
	}
}
