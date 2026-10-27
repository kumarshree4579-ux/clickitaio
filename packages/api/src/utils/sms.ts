export async function sendOtpSms(mobile: string, otp: string) {
  const apiKey = process.env.SMS_API_KEY;
  const senderId = process.env.SMS_SENDER_ID || 'SENDER';
  const templateId = process.env.SMS_TEMPLATE_ID || '';
  const message = `Verify your account using the code: ${otp}. Enjoy a seamless shopping experience. - CLICKIT E-COMMERCE`;

  if (!apiKey) {
    console.log(`[DEV SMS] To: ${mobile} | OTP: ${otp}`);
    return;
  }

  const url = new URL('http://smsfortius.in/V2/apikey.php');
  url.searchParams.append('apikey', apiKey);
  url.searchParams.append('senderid', senderId);
  url.searchParams.append('number', mobile);
  url.searchParams.append('message', message);
  url.searchParams.append('templateid', templateId);

  try {
    const response = await fetch(url.toString());
    const data = await response.text();
    console.log(`SMS sent to ${mobile}. Response: ${data}`);
  } catch (error) {
    console.error('Error sending SMS via smsfortius:', error);
  }
}
