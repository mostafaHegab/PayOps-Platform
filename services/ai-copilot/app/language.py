"""The languages the console offers, and which one a request asks for."""

from typing import Literal

type Language = Literal["en", "ar"]

DEFAULT_LANGUAGE: Language = "en"

# How the prompts name each language. Digits are part of it: the console shows 0-9 in both.
LANGUAGE_NAMES: dict[Language, str] = {
    "en": "English",
    "ar": "Arabic (Modern Standard Arabic, with the digits 0-9)",
}

# For the prompts: the console's Arabic words (apps/ops-console/src/i18n/ar.ts), so an answer and
# the screen beside it say the same. Keep them in step.
ARABIC_TERMS = (
    "In Arabic, use the console's terms: ledger = السجل المالي (not دفتر الأستاذ); "
    "webhook event = حدث دفع; authorization = تفويض; capture = تحصيل; void = إلغاء التفويض; "
    "refund = استرداد; chargeback = استرداد قسري; provider clearing = مستحق من مزود الدفع; "
    "merchant payable = مستحق للتاجر; dead letter = رسالة فاشلة; "
    "replay (an event) = إعادة معالجة الحدث; requeue (a dead letter) = إعادة الرسالة للمعالجة."
)


def parse_accept_language(header: str | None) -> Language:
    """The first supported language of an Accept-Language header.

    The console sends just "en" or "ar". Browsers send a list, best first ("ar-EG,ar;q=0.9,
    en;q=0.8"), so the q values are not read: the order already says the same.

    :param header: The header's value, or None when it wasn't sent.
    :returns: The language; DEFAULT_LANGUAGE when none of them is supported.
    """
    for item in (header or "").split(","):
        # "ar-EG;q=0.9" -> "ar"
        match item.split(";")[0].strip().split("-")[0].lower():
            case "ar":
                return "ar"
            case "en":
                return "en"
    return DEFAULT_LANGUAGE
