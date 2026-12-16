export async function verifyRehearsalAccess(db) {
  const options = db.client.options;

  if (db.databaseName !== 'crm_rehearsal' || !options.srvHost || !options.tls ||
      options.tlsAllowInvalidCertificates || options.tlsAllowInvalidHostnames || options.tlsInsecure) {
    throw new Error('Dedicated rehearsal database required');
  }

  const { authInfo } = await db.command({ connectionStatus: 1 });
  const users = authInfo?.authenticatedUsers;
  const roles = authInfo?.authenticatedUserRoles;

  if (users?.length !== 1 || users[0].user !== 'crm_rehearsal_runtime' || users[0].db !== 'admin' ||
      roles?.length !== 1 || roles[0].role !== 'readWrite' || roles[0].db !== db.databaseName) {
    throw new Error('Unexpected rehearsal permissions');
  }
}
