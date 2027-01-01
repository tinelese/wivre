// Synthetic interoperability input for the destination CI. No deployment data is used.
import {writeFile} from "node:fs/promises";
import {backupBatch,sealBackup} from "./ui/export.js";
const demo = { version: "1.4", timestamp: "2027-01-01T00:00:00Z",
  channels: ["enabled","disabled","archived"].map((status, i) => ({
    type: i === 1 ? "codex" : "openai", name: "Portable " + status, status, ordering_weight: 3 + i,
    base_url: i === 1 ? "https://chatgpt.com/backend-api/codex" : "https://api.example.invalid/v1",
    supported_models:["test-transfer"], default_test_model:"test-transfer", tags:["sample"],
    credentials: i === 1 ? { oauth: {access_token:"test-access",refresh_token:"test-renew",token_type:"Bearer",expires_at:"2030-02-01T00:00:00Z"} }
      : {apiKeys:["test-fixture-"+i+"-alpha","test-fixture-"+i+"-beta"]},
  }))
};
const { file, code } = await sealBackup(backupBatch(demo).rows);
await writeFile(process.argv[2], JSON.stringify({ document: JSON.parse(await file.text()), code },null,2)+"\n");
