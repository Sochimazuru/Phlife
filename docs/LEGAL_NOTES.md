# Legal notes behind the PHLife legal pages — 19 Oct 2026

**Not legal advice.** These notes record what the drafts are based on, and what a Nigerian-qualified lawyer
should confirm. The pages make no compliance or certification claims.

## Sources used

**Nigeria Data Protection Act 2023 (NDPA)**
- **s.24:** processing principles.
- **s.25:** lawful bases. The drafts rely on contract (providing the game), legitimate interests (safety, abuse
  prevention, minimal analytics) and legal obligation.
- **s.27:** information a controller must give before collecting data: its identity, its residence or place of
  business, and its means of communication.
- **ss.34–38:** data subject rights.
- **s.40:** breach notification to the NDPC within 72 hours.
- **ss.41–43:** cross-border transfers.

**NDPC General Application and Implementation Directive (GAID) 2025**
- In force from 19 Sep 2025, replacing the NDPR 2019 and its implementation framework.
- Expects published privacy and cookie notices and 72-hour breach reporting.
- Requires registration of data controllers and processors "of major importance" (DCPMI), in tiers by volume
  and risk.

**Federal Competition and Consumer Protection Act 2018 (FCCPA)**
- Consumer rights and unfair-terms protection. The terms keep statutory rights intact and limit liability only
  to the extent the law allows.

**GDPR Article 3, with EDPB Guidelines 3/2018 (v2.0, 12 Nov 2019)**
- The GDPR reaches a non-EU controller through an EU establishment (Art. 3(1)), or through offering services to,
  or monitoring, people in the EU (Art. 3(2)).

## Applying it to PHLife

1. **Controller identity (s.27).**
   - The pages name CLASSY-TEK LTD with its RC number, and give support@phlife.app as the means of communication.
   - At the owner's instruction they don't print the registered street address. They say it's on the CAC public
     register and will be given on request.
   - **Risk:** s.27 lists "residence or place of business" among the items to *provide*. A pointer to the register
     is a reasonable reading, but it is not certain. If the NDPC or counsel disagree, the lowest-disclosure fix is
     to add the city and state of the place of business.
   - **Owner decision; not a launch blocker for the code.**
2. **DCPMI registration.** Whether PHLife must register depends on the NDPC's thresholds (how many data subjects
   over a period) and the tier. At beta scale it may be below them. Check the current NDPC guidance notice when
   active users grow, and register if required. **No registration is claimed.**
3. **DPO.** Required for DCPMIs. None is named, and the pages don't claim one.
4. **Transfers.** Data is stored in the EU (Render Frankfurt, Supabase EU, Resend EU, Zoho EU). The notice
   discloses the transfer and relies on EU data-protection law and the providers' terms. Counsel should confirm
   this against s.42 (adequacy) and s.43 (other bases). The EU is widely treated as adequate, but no NDPC
   adequacy list was verified here.
5. **EU or French law.**
   - **Art. 3(2):** unlikely to apply on its own. PHLife targets Port Harcourt players, prices in naira, and uses
     Nigerian Pidgin. A merely accessible site isn't "offering" to EU residents.
   - **Art. 3(1):** **may apply** if the people who run PHLife do so from France, because a stable arrangement in
     the EU can be an "establishment". Hosting in the EU alone doesn't make an establishment.
   - The notice is written to work under both regimes: lawful bases, rights, a complaint route to the NDPC and
     the CNIL, retention and transfers.
   - If Art. 3(1) applies, the GDPR applies in full. No EU representative is needed in that case (Art. 27 is only
     for non-established controllers). French cookie rules (CNIL) are satisfied: only a strictly necessary cookie
     is used.
6. **Age.** 18+ is confirmed at sign-up, with the time recorded. No children's data is knowingly processed.
7. **Payments.** Billing is disabled. If Flutterwave top-ups are enabled later, the terms and privacy notice
   need a payments section first. Payment records would then be kept 6 years (CAMA accounting records).

## Facts still needed from the owner

None of these block publication.
- **Optional:** the city and state of the place of business (see point 1).
- **Later:** confirm whether PHLife's management is carried out from France (point 5).
