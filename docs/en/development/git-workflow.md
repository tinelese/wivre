[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/development/git-workflow.md)

# Contribute a focused change

1. Branch from `main` in your fork. Keep the change and its tests together. Do not include local profiles, databases, generated credentials or private fixtures.
2. Follow the [source guide](../development.md). Edit generator inputs, regenerate bindings when needed and inspect the result.
3. Open a pull request against `tinelese/wivre:main`. Include a minimal example, the previous and expected behavior, evidence and any migration or rollback steps. For UI work include both themes and a narrow viewport.
4. Maintainers run the relevant [verification jobs](../../../.github/workflows/) on reviewed source. Release jobs require an owner dispatch. Keep any unverified platform claims explicit.

Use [private reporting](../../../.github/SECURITY.md) for sensitive issues.
