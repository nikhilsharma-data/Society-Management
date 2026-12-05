import {
  DEFAULT_SOCIETY_NAME,
  formatINR,
  type BuildingConfig,
  type FlatArrearsSummary,
  type MaintenanceBill,
} from '../types/society';
import {
  TRANSLATIONS,
  formatMonthLabelLocalized,
  type AppLanguage,
} from '../i18n/translations';

export function normalizeIndianPhoneForWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

function getSocietyTitle(config: BuildingConfig | null, lang: AppLanguage): string {
  if (lang === 'hi') return TRANSLATIONS.hi.societyName;
  if (lang === 'mr') return TRANSLATIONS.mr.societyName;
  return config?.buildingName || DEFAULT_SOCIETY_NAME;
}

export function buildBillReminderMessage(
  bill: MaintenanceBill,
  config: BuildingConfig | null,
  lang: AppLanguage = 'en'
): string {
  const societyName = getSocietyTitle(config, lang);
  const balance = Math.max(0, bill.totalAmount - bill.amountPaid);
  const upi = (config?.upiId || '').trim() || '(Confirm UPI ID with Managing Committee)';
  const monthText = formatMonthLabelLocalized(bill.billingMonth, lang);

  if (lang === 'hi') {
    const lines = [
      `*${societyName}*`,
      `मेंटेनेंस भुगतान रिमाइंडर`,
      ``,
      `फ्लैट: *${bill.flatId}* (${bill.ownerName})`,
      `महीना: ${monthText}`,
      `अंतिम तिथि: ${bill.dueDate}`,
      `देय राशि: *${formatINR(balance)}*`,
    ];
    if (bill.nonOccupancyCharge > 0) {
      lines.push(
        `(सर्विस चार्ज ${formatINR(bill.baseAmount)} + सिंकिंग फंड ${formatINR(
          bill.sinkingFund
        )} + NOC ${formatINR(bill.nonOccupancyCharge)})`
      );
    }
    lines.push(
      ``,
      `सोसायटी UPI ID: ${upi}`,
      `कृपया भुगतान के बाद अपना UTR / ट्रांजेक्शन नंबर सोसायटी ऐप में दर्ज करें।`,
      `— प्रबंध समिति (Managing Committee)`
    );
    return lines.join('\n');
  }

  if (lang === 'mr') {
    const lines = [
      `*${societyName}*`,
      `मेंटेनन्स भरणा आठवण`,
      ``,
      `फ्लॅट: *${bill.flatId}* (${bill.ownerName})`,
      `महिना: ${monthText}`,
      `अंतिम तारीख: ${bill.dueDate}`,
      `देय रक्कम: *${formatINR(balance)}*`,
    ];
    if (bill.nonOccupancyCharge > 0) {
      lines.push(
        `(सर्व्हिस चार्ज ${formatINR(bill.baseAmount)} + सिंकिंग निधी ${formatINR(
          bill.sinkingFund
        )} + NOC ${formatINR(bill.nonOccupancyCharge)})`
      );
    }
    lines.push(
      ``,
      `सोसायटी UPI ID: ${upi}`,
      `कृपया पेमेंट केल्यानंतर तुमचा UTR / ट्रांझॅक्शन नंबर सोसायटी अ‍ॅपमध्ये नोंदवा.`,
      `— व्यवस्थापन समिती (Managing Committee)`
    );
    return lines.join('\n');
  }

  const lines = [
    `*${societyName}*`,
    `Maintenance Payment Reminder`,
    ``,
    `Flat: *${bill.flatId}* (${bill.ownerName})`,
    `Billing Month: ${monthText}`,
    `Due Date: ${bill.dueDate}`,
    `Amount Due: *${formatINR(balance)}*`,
  ];
  if (bill.nonOccupancyCharge > 0) {
    lines.push(
      `(Includes Service Charge ${formatINR(bill.baseAmount)} + Sinking Fund ${formatINR(
        bill.sinkingFund
      )} + NOC ${formatINR(bill.nonOccupancyCharge)})`
    );
  }
  lines.push(
    ``,
    `UPI ID: ${upi}`,
    `Please share the UTR / Transaction Ref inside the society app after payment.`,
    `— Managing Committee`
  );
  return lines.join('\n');
}

export function buildArrearsReminderMessage(
  item: FlatArrearsSummary,
  config: BuildingConfig | null,
  lang: AppLanguage = 'en'
): string {
  const societyName = getSocietyTitle(config, lang);
  const upi = (config?.upiId || '').trim() || '(Confirm UPI ID with Managing Committee)';
  const monthsList = item.unpaidBills
    .map(
      (b) =>
        `• ${formatMonthLabelLocalized(b.billingMonth, lang)}: ${formatINR(
          Math.max(0, b.totalAmount - b.amountPaid)
        )}`
    )
    .join('\n');

  if (lang === 'hi') {
    return [
      `*${societyName}*`,
      `बकाया मेंटेनेंस सूचना`,
      ``,
      `फ्लैट: *${item.flatId}* (${item.ownerName})`,
      `बकाया महीने (${item.unpaidMonthsCount}):`,
      monthsList,
      ``,
      `कुल बकाया राशि: *${formatINR(item.totalArrears)}*`,
      `सोसायटी UPI ID: ${upi}`,
      ``,
      `कृपया जल्द से जल्द बकाया राशि जमा करें और ऐप में UTR नंबर अपडेट करें।`,
      `— सेक्रेटरी / कोषाध्यक्ष`,
    ].join('\n');
  }

  if (lang === 'mr') {
    return [
      `*${societyName}*`,
      `प्रलंबित मेंटेनन्स थकबाकी सूचना`,
      ``,
      `फ्लॅट: *${item.flatId}* (${item.ownerName})`,
      `थकबाकीचे महिने (${item.unpaidMonthsCount}):`,
      monthsList,
      ``,
      `एकूण थकबाकी रक्कम: *${formatINR(item.totalArrears)}*`,
      `सोसायटी UPI ID: ${upi}`,
      ``,
      `कृपया लवकरात लवकर थकबाकी जमा करा आणि अ‍ॅपमध्ये UTR नंबर अपडेट करा.`,
      `— मानद सचिव / खजिनदार`,
    ].join('\n');
  }

  return [
    `*${societyName}*`,
    `Pending Maintenance Arrears Notice`,
    ``,
    `Flat: *${item.flatId}* (${item.ownerName})`,
    `Pending Months (${item.unpaidMonthsCount}):`,
    monthsList,
    ``,
    `Total Outstanding Arrears: *${formatINR(item.totalArrears)}*`,
    `Society UPI ID: ${upi}`,
    ``,
    `Kindly clear the pending dues at the earliest and update your UTR reference.`,
    `— Hon. Secretary / Treasurer`,
  ].join('\n');
}

export function buildReceiptShareMessage(
  bill: MaintenanceBill,
  config: BuildingConfig | null,
  lang: AppLanguage = 'en'
): string {
  const societyName = getSocietyTitle(config, lang);
  const monthText = formatMonthLabelLocalized(bill.billingMonth, lang);

  if (lang === 'hi') {
    return [
      `*${societyName}*`,
      `आधिकारिक मेंटेनेंस रसीद`,
      ``,
      `रसीद नंबर: *${bill.receiptNo || 'CONFIRMED'}*`,
      `फ्लैट: *${bill.flatId}* (${bill.ownerName})`,
      `महीना: ${monthText}`,
      `जमा राशि: *${formatINR(bill.amountPaid)}*`,
      `तरीका: ${bill.paymentMode || 'Confirmed'}${bill.paymentRef ? ` (Ref: ${bill.paymentRef})` : ''}`,
      `भुगतान तारीख: ${bill.paidDate || 'दर्ज'}`,
      ``,
      `समय पर भुगतान के लिए धन्यवाद।`,
      `— ${config?.secretaryName || 'प्रबंध समिति'}`,
    ].join('\n');
  }

  if (lang === 'mr') {
    return [
      `*${societyName}*`,
      `अधिकृत मेंटेनन्स पावती`,
      ``,
      `पावती क्रमांक: *${bill.receiptNo || 'CONFIRMED'}*`,
      `फ्लॅट: *${bill.flatId}* (${bill.ownerName})`,
      `महिना: ${monthText}`,
      `भरलेली रक्कम: *${formatINR(bill.amountPaid)}*`,
      `पद्धत: ${bill.paymentMode || 'Confirmed'}${bill.paymentRef ? ` (Ref: ${bill.paymentRef})` : ''}`,
      `तारीख: ${bill.paidDate || 'नोंदवलेले'}`,
      ``,
      `वेळेवर भरणा केल्याबद्दल धन्यवाद.`,
      `— ${config?.secretaryName || 'व्यवस्थापन समिती'}`,
    ].join('\n');
  }

  return [
    `*${societyName}*`,
    `Official Maintenance Receipt`,
    ``,
    `Receipt No: *${bill.receiptNo || 'CONFIRMED'}*`,
    `Flat: *${bill.flatId}* (${bill.ownerName})`,
    `Month: ${monthText}`,
    `Amount Paid: *${formatINR(bill.amountPaid)}*`,
    `Mode: ${bill.paymentMode || 'Confirmed'}${bill.paymentRef ? ` (Ref: ${bill.paymentRef})` : ''}`,
    `Paid Date: ${bill.paidDate || 'Recorded'}`,
    ``,
    `Thank you for your timely payment.`,
    `— ${config?.secretaryName || 'Managing Committee'}`,
  ].join('\n');
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const cleanPhone = normalizeIndianPhoneForWhatsApp(rawPhone);
  const encoded = encodeURIComponent(message);
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
