package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/project"
	"github.com/tinelese/wivre/internal/ent/user"
	"github.com/tinelese/wivre/internal/ent/userproject"
	"github.com/tinelese/wivre/internal/server/biz"
)

// initProjectName is the project system initialization creates. A fresh
// desktop install renames it to desktopProjectName instead of keeping an
// empty second project.
const initProjectName = "Default"

// desktopAccount makes the desktop owner and its project ready in the
// database the server runs on. The desktop process runs it in process,
// before binding a fresh gateway and when checking an existing login.
type desktopAccount struct {
	client            *ent.Client
	projects          *biz.ProjectService
	preferredLanguage string
	existingOnly      bool
}

var errInteractiveSignIn = errors.New("sign in with an existing gateway account")

// initialize never adopts an existing database. Finish setup before listening,
// including when the user has explicitly enabled LAN access.
func (a desktopAccount) initialize(ctx context.Context, system *biz.SystemService, path string) error {
	ctx = authz.WithSystemBypass(ent.NewContext(ctx, a.client), "desktop-bootstrap")
	initialized, err := system.IsInitialized(ctx)
	if err != nil || initialized {
		return err
	}
	if a.existingOnly {
		return errImportSetup
	}
	secret, err := ownerSecret(path, true)
	if err != nil {
		return err
	}
	err = system.Initialize(ctx, &biz.InitializeSystemParams{
		OwnerEmail: ownerEmail, OwnerPassword: secret, OwnerFirstName: ownerFirstName,
		OwnerLastName: ownerLastName, BrandName: brandName, PreferLanguage: a.preferredLanguage,
	})
	if err != nil {
		return fmt.Errorf("initialize desktop gateway: %w", err)
	}
	return a.ensure(ctx, secret, true)
}

// A restored instance must present its matching credential. Never create,
// reactivate or elevate an account just because its address looks familiar.
func (a desktopAccount) ensure(ctx context.Context, secret string, fresh bool) (err error) {
	ctx = authz.WithSystemBypass(ent.NewContext(ctx, a.client), "desktop-account")
	tx, err := a.client.Tx(ctx)
	if err != nil {
		return fmt.Errorf("start desktop account transaction: %w", err)
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()
	ctx = ent.NewContext(ent.NewTxContext(ctx, tx), tx.Client())

	owner, err := ensureDesktopOwner(ctx, tx.Client(), secret, a.preferredLanguage, fresh)
	if err != nil {
		return err
	}
	if err := a.ensureDesktopProject(contexts.WithUser(ctx, owner), tx.Client(), owner, fresh); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit desktop account: %w", err)
	}
	return nil
}

func ensureDesktopOwner(ctx context.Context, client *ent.Client, secret, preferredLanguage string, fresh bool) (*ent.User, error) {
	existing, err := client.User.Query().Where(user.EmailEQ(ownerEmail)).Only(ctx)
	if err != nil && !ent.IsNotFound(err) {
		return nil, fmt.Errorf("load desktop owner: %w", err)
	}
	if existing == nil || existing.Status != user.StatusActivated || !existing.IsOwner ||
		!lo.Contains(existing.Scopes, "*") || biz.VerifyPassword(existing.Password, secret) != nil {
		return nil, errInteractiveSignIn
	}
	if fresh && preferredLanguage != "" && existing.PreferLanguage != preferredLanguage {
		return existing.Update().SetPreferLanguage(preferredLanguage).Save(ctx)
	}
	return existing, nil
}

func (a desktopAccount) ensureDesktopProject(ctx context.Context, client *ent.Client, owner *ent.User, fresh bool) error {
	existing, err := client.Project.Query().Where(project.NameEQ(desktopProjectName)).Only(ctx)
	if err != nil && !ent.IsNotFound(err) {
		return fmt.Errorf("load desktop project: %w", err)
	}
	if !fresh && (existing == nil || existing.Status != project.StatusActive) {
		return errInteractiveSignIn
	}
	if existing == nil && fresh {
		existing, err = client.Project.Query().Where(project.NameEQ(initProjectName)).Only(ctx)
		if err != nil && !ent.IsNotFound(err) {
			return fmt.Errorf("load initial project: %w", err)
		}
		if existing != nil {
			existing, err = existing.Update().SetName(desktopProjectName).Save(ctx)
			if err != nil {
				return fmt.Errorf("rename initial project: %w", err)
			}
		}
	}
	if existing == nil {
		// CreateProject adds the project's roles and makes owner its owner.
		if _, err := a.projects.CreateProject(ctx, ent.CreateProjectInput{
			Name:        desktopProjectName,
			Description: lo.ToPtr("Requests from Wivre Desktop"),
		}); err != nil {
			return fmt.Errorf("create desktop project: %w", err)
		}
		return nil
	}

	if existing.Status != project.StatusActive {
		if _, err := existing.Update().SetStatus(project.StatusActive).Save(ctx); err != nil {
			return fmt.Errorf("activate desktop project: %w", err)
		}
	}
	member, err := client.UserProject.Query().
		Where(userproject.UserIDEQ(owner.ID), userproject.ProjectIDEQ(existing.ID)).
		Exist(ctx)
	if err != nil {
		return fmt.Errorf("load desktop project membership: %w", err)
	}
	if member {
		return nil
	}
	if !fresh {
		return errInteractiveSignIn
	}
	if _, err := client.UserProject.Create().
		SetUserID(owner.ID).
		SetProjectID(existing.ID).
		SetIsOwner(true).
		Save(ctx); err != nil {
		return fmt.Errorf("join desktop project: %w", err)
	}
	return nil
}
