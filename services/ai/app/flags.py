"""Red-flag patterns. GENERATED from the notebook export (same regexes the browser scorer uses). Lets the service work
even before the trained model file is in place. If you change flags in the notebook, re-export and regenerate this."""
import re

NOFEE = '\\bno\\s+(?:\\w+\\s+)?(?:fees?|costs?|charges?)\\b|free of charge|never\\s+(?:ask|asks|charge|charges|request|requests)|applying is free|free to apply|registration is free'
FLAGS = [
    ('flagfee', '(?:registration|application|admin|administration|processing|booking|placement|training|uniform|medical|visa|clearance|deposit|joining|portfolio|interview|delivery|claim|forms?)\\s+(?:fees?|costs?|payments?|charges?)|\\bpay(?:ment)?\\s+(?:a\\s+|an\\s+|the\\s+|of\\s+)?(?:fee|r\\s?\\d+)|\\br\\s?\\d{2,5}\\b[^.]{0,40}\\b(?:fee|deposit|upfront|to secure|to book|to join|to unlock)|\\bupfront\\b|\\bdeposit\\s+r\\s?\\d+|\\bpay\\s+r\\s?\\d+', True),
    ('flagsendid', '\\b(?:send|whatsapp|email|forward|submit|share|give)\\s+(?:us\\s+|me\\s+)?(?:your\\s+|a\\s+)?(?:copy of (?:your\\s+)?)?(?:id|identity|passport|bank|banking|pin|otp|photos?)\\b|\\benter your (?:cellphone |phone )?(?:pin|otp|id|password)', False),
    ('flagabroad', '\\b(?:overseas|abroad|dubai|thailand|china|qatar|saudi|kuwait|cyprus|europe|canada|australia|cruise ship|cruise)\\b|\\bfree\\s+(?:flights?|tickets?|visas?|accommodation|laptops?)\\b', False),
    ('flagwhatsapp', '\\bwhats\\s?app\\b|\\bwa\\b|\\binbox\\s+me\\b|\\bdm\\s+(?:me|us)\\b', False),
    ('flagfreemail', '[a-z0-9._-]+@(?:gmail|yahoo|hotmail|outlook|webmail)\\.[a-z]+', False),
    ('flagurgency', "\\burgent(?:ly)?\\b|limited\\s+(?:spots|slots|space|places)|\\bhurry\\b|first come|\\bapply\\s+(?:now|immediately|today)\\b|don'?t miss|last chance|\\bonly\\s+\\d+\\s+(?:spots|slots|places)|spots\\s+finish", False),
    ('flagtoogood', 'guarantee[d]?\\b|\\b100\\s?%|easy money|\\bearn\\s+(?:up to\\s+)?(?:r|\\$)\\s?\\d', False),
    ('flagnoexp', 'no\\s+(?:experience|qualifications?|matric|cv)\\s+(?:needed|required|necessary)|matric not required', False),
    ('flagpayacct', '\\b(?:ewallet|e-wallet|cash\\s?send|capitec|fnb|absa|nedbank|standard bank)\\b[^.]{0,30}(?:account|acc|number|details|wallet)|\\baccount\\s+(?:number|no)\\b|\\bbanking details\\b|\\bdeposit\\s+(?:into|to)\\b|\\bvia\\s+(?:ewallet|e-wallet|cash\\s?send|eft)\\b', False),
    ('flagmoneyemoji', '[💰💵💸🤑]', False),
    ('flagagent', '\\b(?:our|the)\\s+agent\\b|\\bagent will\\b|councillor', False),
    ('flagofficial', '\\bofficial\\s+\\w+|\\.gov\\.za|\\.ac\\.za|\\.org\\.za|\\bcareers?\\s+(?:page|portal|website|site)', False),
    ('flagdeadline', 'closing date|\\bdeadline\\b|applications?\\s+close|closes?\\s+on', False),
    ('flagformal', 'shortlisted|reference number|\\bz83\\b|certified (?:copies|copy|id)', False),
]

NOFEE_RX = re.compile(NOFEE)
FLAGS_RX = [(n, re.compile(p), nf) for n, p, nf in FLAGS]

def flag_tokens(raw):
    t = str(raw).lower()
    tnf = NOFEE_RX.sub(" ", t)
    out = ["flagnofee"] if NOFEE_RX.search(t) else []
    return out + [n for n, rx, nf in FLAGS_RX if rx.search(tnf if nf else t)]
