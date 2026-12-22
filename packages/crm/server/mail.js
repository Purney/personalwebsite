export async function sendAlert(to, subject, text, html) {
  const credentials = Buffer.from('api:' + process.env.CRM_MAILGUN_KEY).toString('base64');
  const response = await fetch('https://api.eu.mailgun.net/v3/mg.william-purnell.com/messages', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + credentials },
    body: new URLSearchParams({
      from: html ? 'William Purnell <support@mg.william-purnell.com>' : 'William Purnell CRM <support@mg.william-purnell.com>',
      to, subject, text,
      ...(html ? { html, 'o:tracking': 'no', 'h:Reply-To': 'hello@william-purnell.com' } : {}),
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error('Delivery needs review');
  }
}
