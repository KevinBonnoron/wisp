package sessions

import "testing"

func TestIsOwnerToken(t *testing.T) {
	m := &Manager{ownerKey: []byte("key")}
	token := m.OwnerToken("one")

	if !m.IsOwnerToken("one", token) {
		t.Error("the session's own token was refused")
	}

	for name, accepted := range map[string]bool{
		"empty token":           m.IsOwnerToken("one", ""),
		"another session":       m.IsOwnerToken("two", token),
		"another wisp instance": (&Manager{ownerKey: []byte("other")}).IsOwnerToken("one", token),
	} {
		if accepted {
			t.Errorf("%s was accepted", name)
		}
	}
}
