const SMS_BASE = 'http://smsfortius.in/api/mt/SendSMS';

const TEMPLATES = {
  otp:              '1707173590207546980',
  otp2:             '1777179805044546048',
  orderConfirmed:   '1707173590199372974',
  orderAccepted:    '1707173589916451568',
  orderOutForDel:   '1707173589958231596',
  orderDelivered:   '1707173590214609284',
  orderCancelled:   '1707173589937545385',
  orderCancelApol:  '1707173590184902566',
  orderEdited:      '1707173589926055650',
  paymentFailed:    '1707173589947351060',
  delayApology:     '1707173822559995413',
  welcomeSite:      '1707173590299252369',
  welcomeApp:       '1707173822113152824',
  accountUpdated:   '1707173589969196511',
} as const;

async function sendSms(mobile: string, message: string, templateId: string) {
  const user = process.env.SMS_USERNAME;
  const password = process.env.SMS_PASSWORD;
  const senderid = process.env.SMS_SENDER_ID || 'CKCLIT';
  const peid = process.env.SMS_PEID || '1701173529394313629';

  if (!user || !password) {
    console.log(`[DEV SMS] To: ${mobile} | Template: ${templateId} | Msg: ${message}`);
    return;
  }

  // Normalize mobile — strip country code if present, then prepend 91
  const digits = mobile.replace(/\D/g, '');
  const number = digits.startsWith('91') && digits.length === 12 ? digits : `91${digits.slice(-10)}`;

  const url = new URL(SMS_BASE);
  url.searchParams.set('user', user);
  url.searchParams.set('password', password);
  url.searchParams.set('senderid', senderid);
  url.searchParams.set('channel', 'Trans');
  url.searchParams.set('DCS', '0');
  url.searchParams.set('flashsms', '0');
  url.searchParams.set('number', number);
  url.searchParams.set('text', message);
  url.searchParams.set('route', '14');
  url.searchParams.set('peid', peid);
  url.searchParams.set('DLTTemplateId', templateId);

  try {
    const res = await fetch(url.toString());
    const body = await res.text();
    if (!body.startsWith('0')) console.error(`[SMS] Failed for ${number}: ${body}`);
  } catch (err) {
    console.error('[SMS] Request error:', err);
  }
}

export async function sendOtpSms(mobile: string, otp: string) {
  // Web OTP API (Chrome Android, no SMS permission needed) requires SMS to end with:
  //   \n@<domain> #<otp>
  // The suffix is appended after the approved DLT template body — DLT pattern matching
  // validates only the template structure and ignores this trailing hint line.
  const message = `Verify your account using the code: ${otp}. Enjoy a seamless shopping experience. - CLICKIT E-COMMERCE`;
  await sendSms(mobile, message, TEMPLATES.otp);
}

// export async function sendOtpSms(mobile: string, otp: string) {
//   // Web OTP API (Chrome Android, no SMS permission needed) requires SMS to end with:
//   //   \n@<domain> #<otp>
//   // The suffix is appended after the approved DLT template body — DLT pattern matching
//   // validates only the template structure and ignores this trailing hint line.
//   const message = `Verify your account using the code: ${otp}. Enjoy a seamless shopping experience. - CLICKIT E-COMMERCE\n@clickitltd.in #${otp}`;
//   await sendSms(mobile, message, TEMPLATES.otp2);
// }

export async function sendOrderConfirmedSms(mobile: string, storeName: string) {
  const message = `Your order from ${storeName} is confirmed! We'll notify you when it ships. CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.orderConfirmed);
}

export async function sendOrderAcceptedSms(mobile: string, orderNumber: string, storeName: string) {
  const message = `Great news! Your order # ${orderNumber} has been accepted by ${storeName}.CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.orderAccepted);
}

export async function sendOutForDeliverySms(mobile: string, orderNumber: string, agentName: string) {
  const message = `Great news! Your order # ${orderNumber} is out for delivery today by ${agentName}.CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.orderOutForDel);
}

export async function sendOrderDeliveredSms(mobile: string, orderNumber: string) {
  const message = `Your order # ${orderNumber} has been delivered! We hope you enjoy your purchase. CLICKIT E-COMMERCE`;
  await sendSms(mobile, message, TEMPLATES.orderDelivered);
}

export async function sendOrderCancelledSms(mobile: string, orderNumber: string) {
  const message = `Order # ${orderNumber} cancelled. Refund on its way, please check email. CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.orderCancelled);
}

export async function sendOrderEditedSms(mobile: string, orderNumber: string) {
  const message = `Heads up! Your order # ${orderNumber} has been edited. View details on your Clickit account.`;
  await sendSms(mobile, message, TEMPLATES.orderEdited);
}

export async function sendPaymentFailedSms(mobile: string, orderNumber: string) {
  const message = `Uh oh! There was an issue processing your payment for order # ${orderNumber}. Please update your payment information or retry. CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.paymentFailed);
}

export async function sendDelayApologySms(mobile: string) {
  const message = `We apologize for the delay in your delivery. Rest assured, our team is working hard to get your order to you as soon as possible. We truly appreciate your patience and thank you for choosing us!" CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.delayApology);
}

export async function sendWelcomeSms(mobile: string, storeName: string) {
  const message = `Welcome to ${storeName} on Clickit! Get ready to explore amazing products at Unbeatable Prices.`;
  await sendSms(mobile, message, TEMPLATES.welcomeSite);
}

export async function sendAccountUpdatedSms(mobile: string) {
  const message = `Account updated! Contact us if unexpected. CLICKIT`;
  await sendSms(mobile, message, TEMPLATES.accountUpdated);
}
