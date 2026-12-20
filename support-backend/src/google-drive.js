// Cloudflare stores the original credentials. Remove only surrounding paste
// formatting and the matching environment variable label, never log their values.
function secret(env, key) {
  let value = String(env[key] ?? "").trim();
  if (value.startsWith(key + "=")) value = value.slice(key.length + 1).trim();
  if (value.length >= 2 && ['"', "'"].includes(value[0]) && value.at(-1) === value[0])
    value = value.slice(1,-1).trim();
  return value;
}

class DriveAuthError extends Error {
  constructor(status) {
    super("Google Drive authorization failed");
    this.status = status;
  }
}

export async function getDriveToken(env) {
  const client_id = secret(env, "GOOGLE_CLIENT_ID");
  const client_secret = secret(env, "GOOGLE_CLIENT_SECRET");
  const refresh_token = secret(env, "GOOGLE_REFRESH_TOKEN");
  if (!client_id || !client_secret || !refresh_token)
    throw new DriveAuthError("configuration_missing");

  const body = new URLSearchParams({client_id,client_secret,refresh_token,grant_type:"refresh_token"});
  let response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      // The deployed 2026-01-01 Workers runtime supports manual redirect handling.
      // Reject 3xx below without resending the token to another URL.
      method:"POST", redirect:"manual", signal:AbortSignal.timeout(8000),
      headers:{"Content-Type":"application/x-www-form-urlencoded", "Accept":"application/json"},
      body:body.toString()
    });
  } catch (error) {
    const reason = error?.name;
    if (reason === "TimeoutError" || reason === "AbortError") throw new DriveAuthError("token_timeout");
    if (reason === "TypeError") throw new DriveAuthError("token_request_failed");
    throw new DriveAuthError("token_endpoint_unreachable");
  }
  if (response.status >= 300 && response.status < 400) throw new DriveAuthError("token_redirect");

  const data = await response.json().catch(()=>null);
  if (!response.ok) {
    // Allow only fixed outcomes in the private diagnostic. Provider error text
    // and the credentials never leave this function.
    const reason = data?.error;
    if (reason === "invalid_client") throw new DriveAuthError("invalid_client");
    if (reason === "invalid_grant") throw new DriveAuthError("reauthorize");
    if (reason === "unauthorized_client" || reason === "access_denied")
      throw new DriveAuthError("client_denied");
    if (reason === "invalid_request") throw new DriveAuthError("invalid_request");
    if (reason === "invalid_scope") throw new DriveAuthError("invalid_scope");
    if (response.status === 429 || response.status >= 500)
      throw new DriveAuthError("google_unavailable");
    throw new DriveAuthError("token_http_"+response.status);
  }
  if (!data?.access_token || typeof data.access_token!=="string")
    throw new DriveAuthError("token_missing");
  return data.access_token;
}

export async function createDriveFolder(env) {
  const token = await getDriveToken(env);

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: "KPM Chat Attachments",
        mimeType: "application/vnd.google-apps.folder"
      })
    }
  );

  if (!response.ok) {
    throw new Error("Unable to create Drive folder");
  }

  return response.json();
}

export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;

export async function uploadDriveFile(env, file) {
  if (!file.size || file.size > MAX_ATTACHMENT_SIZE) {
    throw new Error("File must be between 1 byte and 10 MB");
  }

  if (!env.GOOGLE_DRIVE_FOLDER_ID) {
    throw new Error("Google Drive folder is not configured");
  }

  const token = await getDriveToken(env);
  const boundary = "kpm_" + crypto.randomUUID();
  const metadata = {
    name: file.name,
    parents: [env.GOOGLE_DRIVE_FOLDER_ID]
  };

  const body = new Blob([
    "--" + boundary + "\r\n",
    "Content-Type: application/json; charset=UTF-8\r\n\r\n",
    JSON.stringify(metadata),
    "\r\n--" + boundary + "\r\n",
    "Content-Type: application/octet-stream\r\n\r\n",
    file,
    "\r\n--" + boundary + "--\r\n"
  ]);

  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "multipart/related; boundary=" + boundary
      },
      body
    }
  );

  if (!response.ok) {
    throw new Error("Google Drive upload failed");
  }

  return response.json();
}

export async function downloadDriveFile(env, fileId) {
  const token = await getDriveToken(env);

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" +
    encodeURIComponent(fileId) + "?alt=media",
    {
      headers: {
        Authorization: "Bearer " + token
      }
    }
  );

  if (!response.ok) {
    throw new Error("Google Drive download failed");
  }

  return response;
}

export async function deleteDriveFile(env, fileId) {
  const token = await getDriveToken(env);

  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" +
    encodeURIComponent(fileId),
    {
      method: "DELETE",
      headers: {
        Authorization: "Bearer " + token
      }
    }
  );

  if (!response.ok && response.status !== 404) {
    throw new Error("Google Drive cleanup failed");
  }
}

// Only the Worker can read the OAuth secret. Store a coarse outcome privately,
// never a token, folder identifier, attachment name or Google response.
export async function checkDriveAccess(env, adminRetry = false) {
  const db = env.DB;
  const row = await db.prepare(`INSERT INTO support_provider_health(provider,checked_at,status)
    VALUES('drive',unixepoch(),'checking') ON CONFLICT(provider) DO UPDATE SET
    checked_at=excluded.checked_at,status='checking'
    WHERE checked_at < unixepoch()-CASE
     WHEN ?=1 THEN 30 WHEN status='ready' THEN 3600
     WHEN status='checking' THEN 90
     WHEN status IN ('token_endpoint_unreachable','token_timeout','token_request_failed') THEN 60
     ELSE 300 END RETURNING checked_at`)
    .bind(Number(adminRetry)).first();
  if (!row) return;
  let status = "configuration_missing";
  if (env.GOOGLE_DRIVE_FOLDER_ID && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) {
    try {
      status = "authorization_failed";
      const token = await getDriveToken(env);
      status = "folder_unavailable";
      const response = await fetch("https://www.googleapis.com/drive/v3/files/" +
        encodeURIComponent(env.GOOGLE_DRIVE_FOLDER_ID) +
        "?supportsAllDrives=true&fields=mimeType,trashed,capabilities(canAddChildren)", {
        headers: {Authorization: "Bearer " + token}, redirect:"manual", signal: AbortSignal.timeout(8000)
      });
      if (response.status === 404) status = "folder_not_found";
      if (response.status === 403) status = "folder_denied";
      if (response.ok) {
        const folder = await response.json();
        status = !folder.trashed && folder.mimeType === "application/vnd.google-apps.folder"
          && folder.capabilities?.canAddChildren === true ? "ready" : "folder_not_writable";
      }
    } catch (e) {
      if (e instanceof DriveAuthError) status = e.status;
    }
  }
  await db.prepare("UPDATE support_provider_health SET status=? WHERE provider='drive' AND checked_at=?")
    .bind(status,row.checked_at).run();
}
