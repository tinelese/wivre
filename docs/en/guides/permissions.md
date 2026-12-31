[Wivre guide](../index.md) · [Detailed references](../advanced.md) · [简体中文](../../zh/guides/permissions.md)

# Roles and scopes

The gateway owner manages instance-wide settings, including extension installation and backups. System roles can delegate selected operations. Project roles apply to a particular project. A client uses a project key, with its own permitted models, profiles and limits.

| Task | Check |
|---|---|
| Switch projects | Confirm the active project before creating a key or viewing usage. |
| Review usage | A project member view and a gateway-wide user report cover different populations. |
| View a provider balance | Listing extension sources requires `read_settings`, `read_channels` and `read_plugins`. An actual account query additionally requires `write_channels`. |
| Open an extension page | Page GraphQL operations require matching permission on both the signed-in user and the installation. |

Test with a separate account that holds only the intended role. Verify what it can see in each project before inviting more members. [Extension permissions](../sdk.md) · [Key profiles](api-key-profiles.md)
