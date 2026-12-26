package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/google/uuid"
)

type gatewayAddress struct {
	Address    string `json:"address"`
	InstanceID string `json:"instanceId"`
}
type gatewayBook []gatewayAddress

const maxGateways = 8

func readGateways(dir string) (gatewayBook, error) {
	if dir == "" {
		return nil, errors.New("desktop profile unavailable")
	}
	raw, err := os.ReadFile(filepath.Join(dir, "gateways.json"))
	var list gatewayBook
	if errors.Is(err, os.ErrNotExist) {
		raw, err = os.ReadFile(filepath.Join(dir, "gateway.json"))
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		var pair [2]string
		if err := json.Unmarshal(raw, &pair); err != nil {
			return nil, err
		}
		list = gatewayBook{{Address: pair[0], InstanceID: pair[1]}}
	} else if err != nil {
		return nil, err
	} else if err := json.Unmarshal(raw, &list); err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	if len(list) > maxGateways {
		return nil, fmt.Errorf("too many gateways")
	}
	for _, entry := range list {
		normal, err := remoteBase(entry.Address)
		if err != nil || normal != entry.Address || uuid.Validate(entry.InstanceID) != nil || seen[normal] {
			return nil, errors.New("invalid saved gateway")
		}
		seen[normal] = true
	}
	return list, nil
}

func (b gatewayBook) identity(base string) string {
	for _, item := range b {
		if item.Address == base {
			return item.InstanceID
		}
	}
	return ""
}

// A recent gateway never stores login material. Removing a bookmark does
// not delete the remote instance or any server-side account.
func (b gatewayBook) update(base, id string) gatewayBook {
	next := gatewayBook{}
	if id != "" {
		next = append(next, gatewayAddress{base, id})
	}
	for _, item := range b {
		if base != item.Address && len(next) < maxGateways {
			next = append(next, item)
		}
	}
	return next
}

func (b gatewayBook) save(dir string) error {
	if dir == "" {
		return errors.New("desktop profile unavailable")
	}
	data, err := json.MarshalIndent(b, "", "  ")
	if err != nil {
		return err
	}
	temp, err := os.CreateTemp(dir, ".gateways-*.json")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	if _, err = temp.Write(data); err == nil {
		err = temp.Sync()
	}
	closeErr := temp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(temp.Name(), filepath.Join(dir, "gateways.json"))
}
