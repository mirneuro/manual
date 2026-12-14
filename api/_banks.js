// Built-in quiz questions WITH their answers. Kept on the server only (files starting with "_" are not
// routes and are never served), so the answers can't be read in the browser. api/exam.js uses them.

export const BANKS = {
 "hipaa": {
  "title": "HIPAA & Privacy",
  "questions": [
   {
    "q": "PHI stands for:",
    "opts": [
     "Personal Health Information",
     "Protected Health Information",
     "Private Health Identity",
     "Patient Health Insurance"
    ],
    "ans": 1
   },
   {
    "q": "How many categories of identifiers make up PHI under HIPAA?",
    "opts": [
     "10",
     "14",
     "18",
     "21"
    ],
    "ans": 2
   },
   {
    "q": "Which of the following may be shared WITHOUT written patient authorization?",
    "opts": [
     "Releasing records to a life insurance company",
     "Sharing records for treatment, payment, and operations",
     "Sharing records with a patient's employer",
     "Disclosing records for marketing purposes"
    ],
    "ans": 1
   },
   {
    "q": "The Minimum Necessary Standard means:",
    "opts": [
     "Always share complete records when requested",
     "Share only the minimum information needed for the purpose",
     "Get at least two approvals before sharing any PHI",
     "Keep all records for at least 5 years"
    ],
    "ans": 1
   },
   {
    "q": "You accidentally fax PHI to the wrong number. You should:",
    "opts": [
     "Call the recipient and ask them to discard it — no further action",
     "Delete the sent log and say nothing",
     "Report it immediately to your supervisor and Privacy Officer",
     "Wait to see if a complaint is filed before acting"
    ],
    "ans": 2
   },
   {
    "q": "How long does a covered entity have to notify affected patients after discovering a reportable breach?",
    "opts": [
     "30 days",
     "60 days",
     "90 days",
     "6 months"
    ],
    "ans": 1
   },
   {
    "q": "Which of the following IS permitted under HIPAA without patient authorization?",
    "opts": [
     "Accessing a coworker's record out of curiosity",
     "Discussing a patient's diagnosis in the waiting room where others can hear",
     "Sharing records with the patient's treating specialist",
     "Texting a patient's diagnosis from your personal phone"
    ],
    "ans": 2
   },
   {
    "q": "When leaving a voicemail for a patient, you should:",
    "opts": [
     "Leave diagnosis and next steps so they can prepare",
     "Leave only your name, practice name, callback number, and a general message",
     "Leave detailed medication information for the pharmacy",
     "Never leave voicemails under any circumstances"
    ],
    "ans": 1
   },
   {
    "q": "The maximum civil penalty per violation category per year under HIPAA is:",
    "opts": [
     "$50,000",
     "$500,000",
     "$1,000,000",
     "$1,900,000"
    ],
    "ans": 3
   },
   {
    "q": "Your EHR login credentials should:",
    "opts": [
     "Be shared with your supervisor for urgent after-hours access",
     "Be shared with IT staff during support calls",
     "Never be shared with anyone",
     "Be shared with coworkers covering your shift"
    ],
    "ans": 2
   },
   {
    "q": "Which of the following is a HIPAA-compliant way to dispose of paper PHI?",
    "opts": [
     "Placing it face-down in the recycling bin",
     "Tearing it in half and discarding in the trash",
     "Cross-cut shredding using the designated shred bin",
     "Keeping it on file indefinitely to be safe"
    ],
    "ans": 2
   },
   {
    "q": "Posting about an 'interesting patient case' on social media without using the patient's name:",
    "opts": [
     "Is permitted as long as no name is used",
     "Is permitted if the patient cannot be identified",
     "Is still a potential HIPAA violation if the case is identifiable",
     "Is always permitted as educational content"
    ],
    "ans": 2
   },
   {
    "q": "A patient's family member calls asking about their loved one's diagnosis. You should:",
    "opts": [
     "Share the information — family members always have a right to know",
     "Confirm the patient has authorized that person before sharing any PHI",
     "Share basic diagnosis information since it is a family member",
     "Transfer them to a provider — staff cannot speak to family at all"
    ],
    "ans": 1
   },
   {
    "q": "Which of the following is NOT considered ePHI?",
    "opts": [
     "Patient records stored on the EHR server",
     "A lab result emailed through a HIPAA-compliant system",
     "A paper chart that has never been scanned",
     "A fax transmission containing patient records"
    ],
    "ans": 2
   },
   {
    "q": "A Business Associate Agreement (BAA) is required:",
    "opts": [
     "Only for companies that provide direct patient care",
     "For any vendor who may access PHI on behalf of the practice",
     "Only when the practice shares more than 100 records",
     "Only for IT companies"
    ],
    "ans": 1
   },
   {
    "q": "Which category of PHI carries EXTRA protections beyond standard HIPAA at both the federal and Maryland state level?",
    "opts": [
     "General lab results",
     "Psychotherapy notes and substance use disorder records",
     "Billing records",
     "Appointment scheduling data"
    ],
    "ans": 1
   },
   {
    "q": "If you notice a coworker has accessed a patient's chart without a legitimate work reason, you should:",
    "opts": [
     "Ignore it — it is not your responsibility",
     "Mention it casually to the coworker and let them handle it",
     "Report it to your supervisor or Privacy Officer",
     "Wait until annual review to bring it up"
    ],
    "ans": 2
   },
   {
    "q": "Standard SMS text messaging with patient PHI from a personal phone is:",
    "opts": [
     "Permitted as long as the message is brief",
     "Permitted if you delete the message immediately after",
     "A Security Rule violation regardless of the message length",
     "Permitted for non-clinical information like appointment reminders"
    ],
    "ans": 2
   },
   {
    "q": "Under Maryland law, adult medical records must be retained for a minimum of:",
    "opts": [
     "3 years",
     "5 years",
     "7 years",
     "10 years"
    ],
    "ans": 1
   },
   {
    "q": "A patient requests a copy of their medical records. The practice:",
    "opts": [
     "May deny the request if the patient has an outstanding balance",
     "Must respond within 30 days and cannot withhold records due to a balance",
     "May take up to 90 days if the request is complex",
     "May charge any amount they choose for the copies"
    ],
    "ans": 1
   }
  ]
 },
 "sbar": {
  "title": "SBAR Clinical Communication",
  "questions": [
   {
    "q": "What does SBAR stand for?",
    "opts": [
     "Situation, Background, Assessment, Recommendation",
     "Summary, Brief, Action, Review",
     "Status, Background, Analysis, Response",
     "Situation, Baseline, Assessment, Report"
    ],
    "ans": 0,
    "exp": "SBAR = Situation, Background, Assessment, Recommendation — a four-part structure for clinical communication."
   },
   {
    "q": "Which SBAR component should you lead with when calling a provider about an urgent change?",
    "opts": [
     "Background — give the full history first",
     "Assessment — tell them what you think is wrong",
     "Situation — who you are, who the patient is, and the problem in one sentence",
     "Recommendation — tell them what you need"
    ],
    "ans": 2,
    "exp": "Always lead with Situation so the provider immediately knows why you are calling and can judge urgency."
   },
   {
    "q": "A patient calls and says they have had a 9/10 headache for two days after starting a new medication. Before calling the provider, what should you do?",
    "opts": [
     "Transfer the call directly to the provider",
     "Collect the patient's full SBAR — symptoms, medication name, what they have tried, and any red-flag symptoms — before escalating",
     "Tell the patient to go to the ER immediately",
     "Document the call and schedule a follow-up appointment"
    ],
    "ans": 1,
    "exp": "Gather the full SBAR from the patient first, then report it to the provider as a complete, organized picture."
   },
   {
    "q": "In the Assessment component, you are unsure what is causing the patient's symptoms. What is the correct thing to say?",
    "opts": [
     "Skip the Assessment since you don't have an answer",
     "Say 'I'm not sure what's happening, but I'm worried' — this is a valid clinical statement",
     "List only the vital signs and avoid any impression",
     "Tell the provider you will call back when you have an answer"
    ],
    "ans": 1,
    "exp": "Stating 'I'm not sure what's happening, but I'm worried' is clinically appropriate and a valid reason to escalate."
   },
   {
    "q": "A patient calls to report fever, chills, and headache the morning after a Tysabri infusion. What is your FIRST action?",
    "opts": [
     "Tell the patient mild fevers are normal after infusions and to call back if it gets worse",
     "Collect full SBAR — infusion date, temperature, associated symptoms — then report to the provider urgently",
     "Transfer directly to the provider without collecting information",
     "Schedule the patient for a follow-up next week"
    ],
    "ans": 1,
    "exp": "Collect the complete SBAR first, then report urgently. Post-infusion reactions require same-day provider evaluation."
   },
   {
    "q": "A patient's family calls to report an elderly Parkinson's patient fell, struck his head, and is confused. What do you do?",
    "opts": [
     "Tell the family to bring him to the office",
     "Collect full SBAR and schedule same-day urgent visit",
     "Direct the family to call 911 immediately, then notify the provider using SBAR",
     "Ask the family to monitor him and call back in an hour"
    ],
    "ans": 2,
    "exp": "Head trauma + new confusion in an elderly patient is a 911 emergency. Direct the family to EMS first, then notify the provider."
   },
   {
    "q": "What is closed-loop communication in SBAR?",
    "opts": [
     "Closing the chart after a call is complete",
     "Ending every SBAR that produces an order by reading it back and getting verbal confirmation",
     "Locking the EHR during a call to prevent changes",
     "Sending a secure message after every verbal conversation"
    ],
    "ans": 1,
    "exp": "Closed-loop = read the order back and get confirmation before hanging up. This prevents misheard verbal orders."
   },
   {
    "q": "Which SBAR component includes vital signs, focused exam findings, and your clinical impression?",
    "opts": [
     "Situation",
     "Background",
     "Assessment",
     "Recommendation"
    ],
    "ans": 2,
    "exp": "Assessment = current vitals, findings, what has changed from baseline, and your impression of what is happening."
   },
   {
    "q": "A patient calls requesting a Keppra refill with 3 days left. Why is this considered urgent?",
    "opts": [
     "It is not urgent — 3 days is plenty of time",
     "Keppra is a controlled substance that requires DEA approval",
     "Keppra is an anti-epileptic medication — a gap in therapy can trigger breakthrough seizures",
     "Keppra requires a prior authorization that takes weeks"
    ],
    "ans": 2,
    "exp": "Anti-epileptic medications must not be interrupted. A gap can trigger breakthrough seizures — route to the provider the same day."
   },
   {
    "q": "The Background component of SBAR should include:",
    "opts": [
     "Your name, role, and the reason for calling",
     "Diagnosis, relevant history, current meds, allergies, and recent procedures or labs",
     "Current vital signs and physical exam findings",
     "Your specific request and what you have already done"
    ],
    "ans": 1,
    "exp": "Background gives the provider the clinical context they need: diagnosis, history, medications, allergies, and recent data."
   },
   {
    "q": "Which TeamSTEPPS phrase helps staff escalate when a concern is not addressed?",
    "opts": [
     "STAT — Stop, Think, Act, Transfer",
     "CUS — I'm Concerned, I'm Uncomfortable, this is a Safety issue",
     "ISBAR — Identify, Situation, Background, Assessment, Recommendation",
     "READ — Repeat, Evaluate, Act, Document"
    ],
    "ans": 1,
    "exp": "CUS words from TeamSTEPPS: 'I'm Concerned, I'm Uncomfortable, this is a Safety issue.' These signal escalation to any level."
   },
   {
    "q": "In a true emergency (active seizure, stroke symptoms, anaphylaxis), when should you do the SBAR?",
    "opts": [
     "Complete the full SBAR before calling for help",
     "Gather all information first, then activate the emergency response",
     "Activate the emergency response or call 911 first — do the SBAR as help arrives",
     "Do not use SBAR in emergencies; call 911 and say nothing else"
    ],
    "ans": 2,
    "exp": "In true emergencies, call for help first. Do the SBAR as the response arrives — do not delay action to prepare a report."
   },
   {
    "q": "After a patient phone call that resulted in a verbal order, what must you document?",
    "opts": [
     "Nothing — verbal conversations are not documented",
     "Only the order received",
     "Who you called, when, what was said, and the orders received",
     "The patient's insurance information"
    ],
    "ans": 2,
    "exp": "Always chart: who you called, the time, what was communicated, and all orders received. No documentation = no record of the escalation."
   },
   {
    "q": "SBAR was originally developed for use in:",
    "opts": [
     "Hospital emergency departments",
     "US Navy nuclear submarines",
     "Kaiser Permanente hospitals",
     "The Joint Commission accreditation program"
    ],
    "ans": 1,
    "exp": "SBAR originated as a communication technique on US Navy nuclear submarines and was adapted for healthcare by Kaiser Permanente."
   },
   {
    "q": "If you call a provider with a concern and your concern is not addressed, what is your next step?",
    "opts": [
     "Accept the response and move on — you've done your part",
     "Document that you called and wait for the patient to call back",
     "Escalate to the next level using the same SBAR and CUS words",
     "Do not escalate — that is considered insubordination"
    ],
    "ans": 2,
    "exp": "If your concern is not addressed, escalate to the next level (supervising physician, medical director) with the same SBAR and use CUS words."
   }
  ]
 },
 "fdq": {
  "title": "Front Desk Operations",
  "department": "Front Desk",
  "questions": [
   {
    "q": "A new patient calls to schedule. Before booking, you must confirm:",
    "opts": [
     "That a referral is on file if required by their insurance",
     "Their preferred appointment time",
     "That they have a credit card on file",
     "Their pharmacy information"
    ],
    "ans": 0
   },
   {
    "q": "A patient arrives without their insurance card. You should:",
    "opts": [
     "Reschedule the appointment",
     "Ask them to call insurance from the waiting room",
     "Look up coverage using the chart or ask for their member ID verbally",
     "Send them home to retrieve it"
    ],
    "ans": 2
   },
   {
    "q": "Co-pays should be collected:",
    "opts": [
     "After the visit when the claim processes",
     "At check-out only",
     "At check-in before the patient is roomed",
     "Only if the patient requests a receipt"
    ],
    "ans": 2
   },
   {
    "q": "A patient calls saying they are having a seizure right now. You should:",
    "opts": [
     "Schedule an urgent same-day appointment",
     "Tell them to call 911 immediately and stay on the line if possible",
     "Take a message for the provider to call back",
     "Transfer to the nurse line"
    ],
    "ans": 1
   },
   {
    "q": "When a patient requests a medication refill by phone, the correct action is:",
    "opts": [
     "Relay the request to the provider or MA for review",
     "Approve it if they are an established patient",
     "Tell them to request it at their next visit",
     "Contact the pharmacy directly without telling the provider"
    ],
    "ans": 0
   },
   {
    "q": "A new patient intake packet must include:",
    "opts": [
     "Only the insurance card copy",
     "Demographics, insurance, medical history, and signed consent forms",
     "Just the co-pay receipt",
     "The referring provider's NPI only"
    ],
    "ans": 1
   },
   {
    "q": "A patient says a family member will be picking up their records. You should:",
    "opts": [
     "Release records if the family member has a photo ID",
     "Ask the family member to sign a release form",
     "Only release records if a signed patient authorization is on file",
     "Call the patient to confirm verbally — no documentation needed"
    ],
    "ans": 2
   },
   {
    "q": "If a patient is a no-show, your next step is:",
    "opts": [
     "Delete the appointment slot",
     "Document it and attempt to reschedule per practice protocol",
     "Call the patient immediately regardless of time",
     "Notify billing only"
    ],
    "ans": 1
   },
   {
    "q": "Which patients typically require an active referral on file before the visit?",
    "opts": [
     "All patients",
     "Medicare patients only",
     "Patients whose insurance requires a PCP referral (e.g., HMO plans)",
     "Medicaid patients only"
    ],
    "ans": 2
   },
   {
    "q": "A patient disputes a co-pay amount at check-in. You should:",
    "opts": [
     "Waive the co-pay to avoid conflict",
     "Accept whatever they want to pay",
     "Explain the co-pay is set by their insurance and offer a receipt; escalate to billing if needed",
     "Tell them to call their insurance themselves"
    ],
    "ans": 2
   },
   {
    "q": "A patient presents without an appointment and requests to be seen urgently. You should:",
    "opts": [
     "Schedule them for next week",
     "Notify the MA and provider immediately to assess urgency",
     "Tell them walk-ins are not accepted",
     "Ask them to call back later"
    ],
    "ans": 1
   },
   {
    "q": "When verifying insurance eligibility, you should check:",
    "opts": [
     "Only that the card is not expired",
     "Active coverage, copay, deductible status, referral requirements, and in-network status",
     "Just the group number",
     "The patient's pharmacy plan only"
    ],
    "ans": 1
   },
   {
    "q": "A patient becomes verbally aggressive at the front desk. You should:",
    "opts": [
     "Argue back to defend the practice",
     "Remain calm, de-escalate, and involve a supervisor if needed",
     "Call 911 immediately",
     "Ignore them"
    ],
    "ans": 1
   },
   {
    "q": "Checking in a patient who owes a previous balance, you should:",
    "opts": [
     "Refuse to check them in",
     "Note the balance and alert billing — do not deny care",
     "Collect the full balance before rooming",
     "Delete the balance"
    ],
    "ans": 1
   },
   {
    "q": "A provider asks you to schedule a patient as 'ASAP.' This means:",
    "opts": [
     "Schedule within 6 months",
     "Schedule at the next available slot within 24–72 hours depending on urgency",
     "Schedule at the patient's convenience",
     "It is low priority"
    ],
    "ans": 1
   },
   {
    "q": "Sensitive patient information should never be:",
    "opts": [
     "Entered into the EHR",
     "Discussed loudly at the front desk where others can hear",
     "Shared with the provider",
     "Kept in a locked chart"
    ],
    "ans": 1
   },
   {
    "q": "When a patient has a secondary insurance, you should:",
    "opts": [
     "Only bill the primary",
     "Collect copay from primary only and bill both insurances in correct COB order",
     "Ask the patient which one they prefer",
     "Ignore the secondary"
    ],
    "ans": 1
   },
   {
    "q": "End-of-day cash reconciliation requires:",
    "opts": [
     "A rough estimate of payments collected",
     "Exact match of all payments collected against the appointment log and receipts",
     "Only the credit card total",
     "Just noting any discrepancies verbally"
    ],
    "ans": 1
   },
   {
    "q": "A patient requests their records be sent to another provider. You must:",
    "opts": [
     "Send immediately without any form",
     "Obtain a signed HIPAA-compliant authorization before releasing",
     "Ask the provider's permission only",
     "Send via email without encryption"
    ],
    "ans": 1
   },
   {
    "q": "When a patient who does not speak English arrives, you should:",
    "opts": [
     "Ask a family member to translate all medical information",
     "Use a qualified medical interpreter service per HIPAA and language access requirements",
     "Reschedule until they bring an interpreter",
     "Use Google Translate on your phone"
    ],
    "ans": 1
   }
  ]
 },
 "maq": {
  "title": "Medical Assistant Procedures",
  "department": "Medical Assistants",
  "questions": [
   {
    "q": "Before rooming a patient, the MA should review:",
    "opts": [
     "Only the chief complaint",
     "Last visit note, current medications, pending labs, and reason for today's visit",
     "Insurance information only",
     "Referral status only"
    ],
    "ans": 1
   },
   {
    "q": "Blood pressure should ideally be taken:",
    "opts": [
     "Immediately after the patient walks in",
     "After the patient has been seated and resting for at least 5 minutes",
     "While the patient is standing",
     "Only if ordered by the provider"
    ],
    "ans": 1
   },
   {
    "q": "A patient on Tysabri must have their JCV antibody index checked every:",
    "opts": [
     "3 months",
     "6 months",
     "12 months",
     "Only at initiation"
    ],
    "ans": 1
   },
   {
    "q": "Vitamin B12 injections are given by which route?",
    "opts": [
     "Intravenous (IV)",
     "Subcutaneous (SQ)",
     "Intramuscular (IM)",
     "Intradermal (ID)"
    ],
    "ans": 2
   },
   {
    "q": "Before an EEG, patients should be instructed to:",
    "opts": [
     "Fast for 4 hours and avoid all medications",
     "Arrive with clean, dry hair — no oils, sprays, or conditioners",
     "Shave their head",
     "Wear a hat to the appointment"
    ],
    "ans": 1
   },
   {
    "q": "When a medication requires prior authorization, the MA should:",
    "opts": [
     "Tell the patient to call the insurance company",
     "Initiate the PA process and document it in the chart",
     "Wait for the provider to bring it up at the next visit",
     "Ask the pharmacy to substitute"
    ],
    "ans": 1
   },
   {
    "q": "A patient discloses active suicidal ideation during rooming. You should:",
    "opts": [
     "Document it and room the patient as normal",
     "Immediately notify the provider before leaving the patient alone",
     "Tell the patient to call a hotline",
     "Schedule a follow-up for next week"
    ],
    "ans": 1
   },
   {
    "q": "Documenting allergies correctly requires:",
    "opts": [
     "Only the medication name",
     "The medication name AND the specific reaction (e.g., rash, anaphylaxis)",
     "Writing 'NKDA' if the patient says no allergies",
     "Only documenting new allergies"
    ],
    "ans": 1
   },
   {
    "q": "A critical lab value is received. You should:",
    "opts": [
     "File it and wait for provider review at end of day",
     "Immediately bring it to the provider's attention",
     "Call the patient first",
     "Send a portal message and wait"
    ],
    "ans": 1
   },
   {
    "q": "EMG/nerve conduction studies require the patient to:",
    "opts": [
     "Fast overnight",
     "Avoid lotions/oils on the skin and wear loose-fitting clothing",
     "Take extra pain medication before the study",
     "Stop all medications 48 hours prior"
    ],
    "ans": 1
   },
   {
    "q": "CPT code 64616 for cervical Botox is a bilateral procedure and requires:",
    "opts": [
     "Modifier -25",
     "-50 modifier appended to the code",
     "No modifier",
     "Modifier -59"
    ],
    "ans": 1
   },
   {
    "q": "Before administering a Botox injection, the MA must confirm:",
    "opts": [
     "Insurance is verified and PA is approved",
     "The patient's preferred injection sites",
     "The pharmacy has the drug",
     "The provider's schedule"
    ],
    "ans": 0
   },
   {
    "q": "When a patient reports a new allergy during rooming, you must:",
    "opts": [
     "Note it verbally and tell the provider later",
     "Immediately document it in the allergy section of the EHR before the provider enters",
     "Wait until end of visit",
     "Only document if it is to a prescription medication"
    ],
    "ans": 1
   },
   {
    "q": "A vial sticker for Botox must include:",
    "opts": [
     "Only the patient's name",
     "Patient name, DOB, drug name, lot number, expiration date, units drawn, and date/time prepared",
     "Just the units drawn",
     "The provider's NPI only"
    ],
    "ans": 1
   },
   {
    "q": "For a small fiber biopsy appointment, the MA should instruct the patient to:",
    "opts": [
     "Fast overnight",
     "Discontinue all medications",
     "Not apply lotion to the biopsy site area and wear loose clothing",
     "Shave the biopsy area at home"
    ],
    "ans": 2
   },
   {
    "q": "Medication reconciliation must be completed:",
    "opts": [
     "Annually at the wellness visit only",
     "At every visit — review and update the full medication list including OTCs and supplements",
     "Only when the patient reports a change",
     "By front desk during check-in"
    ],
    "ans": 1
   },
   {
    "q": "When a provider marks an order as STAT in the EHR, the MA must:",
    "opts": [
     "Process it at end of day",
     "Act on it immediately — same day",
     "Route it to billing first",
     "Wait for the patient to ask about it"
    ],
    "ans": 1
   },
   {
    "q": "If an EEG lead falls off during the study, you should:",
    "opts": [
     "End the study and reschedule",
     "Reapply it using conductive paste and continue per protocol",
     "Document it and ignore it",
     "Ask the patient to hold it in place"
    ],
    "ans": 1
   },
   {
    "q": "Patient education materials should be:",
    "opts": [
     "Given only when the patient asks",
     "Provided at every visit relevant to the patient's conditions and documented in the chart",
     "Mailed after the visit",
     "Optional — based on MA preference"
    ],
    "ans": 1
   },
   {
    "q": "An MA should interrupt a provider during a patient encounter:",
    "opts": [
     "Never under any circumstances",
     "Only for a life-threatening emergency or urgent patient safety concern",
     "To ask about scheduling",
     "When a phone call comes in"
    ],
    "ans": 1
   }
  ]
 },
 "scq": {
  "title": "Scheduling & Patient Flow",
  "department": "Scheduling",
  "questions": [
   {
    "q": "A new neurology patient appointment is typically scheduled for:",
    "opts": [
     "15 minutes",
     "30 minutes",
     "60 minutes or more depending on complexity",
     "10 minutes"
    ],
    "ans": 2
   },
   {
    "q": "When scheduling an EMG, you must confirm:",
    "opts": [
     "The patient has a credit card on file",
     "The order is signed, diagnosis documented, and patient knows prep instructions",
     "The patient has never had an EMG before",
     "Insurance approval is not needed"
    ],
    "ans": 1
   },
   {
    "q": "Botox injections for migraines are typically scheduled every:",
    "opts": [
     "4 weeks",
     "8 weeks",
     "12 weeks",
     "6 months"
    ],
    "ans": 2
   },
   {
    "q": "An MVA patient requires which additional documentation?",
    "opts": [
     "A copy of their driver's license",
     "Accident date, claim number, adjuster name, and attorney info if applicable",
     "Only their insurance card",
     "A police report faxed to the office"
    ],
    "ans": 1
   },
   {
    "q": "When a provider is out and a patient calls with an urgent neurological symptom:",
    "opts": [
     "Schedule them with any available provider",
     "Tell them to go to the ER",
     "Schedule them as urgent with the covering provider and document the concern",
     "Take a message and wait for their regular provider to return"
    ],
    "ans": 2
   },
   {
    "q": "Which appointment type requires pre-certification before scheduling?",
    "opts": [
     "Follow-up office visits",
     "EEG and advanced imaging (MRI/CT)",
     "Blood pressure checks",
     "Allergy testing"
    ],
    "ans": 1
   },
   {
    "q": "Infusion appointments must be scheduled with confirmation of:",
    "opts": [
     "Patient's preferred time only",
     "Active authorization, drug availability, and a signed order",
     "Just the referral",
     "Only the insurance ID number"
    ],
    "ans": 1
   },
   {
    "q": "When a patient cancels same-day, the appointment slot should be:",
    "opts": [
     "Left open",
     "Offered to patients on the waitlist",
     "Blocked for the rest of the day",
     "Deleted from the system"
    ],
    "ans": 1
   },
   {
    "q": "A STAT referral appointment means the patient should be seen:",
    "opts": [
     "Within 6 months",
     "Within 30 days",
     "Within 24-72 hours depending on urgency",
     "At the patient's convenience"
    ],
    "ans": 2
   },
   {
    "q": "When scheduling an EEG, patients should be instructed to avoid:",
    "opts": [
     "All food and water",
     "Hair products (oils, sprays, conditioners) on the day of the study",
     "All prescription medications",
     "Driving entirely on that day"
    ],
    "ans": 1
   },
   {
    "q": "A patient calls to reschedule a procedure. Before changing the appointment you must:",
    "opts": [
     "Simply move it to the next slot",
     "Verify the PA is still valid for the new date and that drug/supplies can be arranged",
     "Ask the provider first",
     "Check if the patient has a balance"
    ],
    "ans": 1
   },
   {
    "q": "When booking an appointment with a new provider for a transferred patient, you should:",
    "opts": [
     "Copy the previous provider's schedule exactly",
     "Verify the new provider accepts the patient's insurance before booking",
     "Schedule immediately without verification",
     "Ask the patient to confirm the insurance themselves"
    ],
    "ans": 1
   },
   {
    "q": "A double-booked appointment is discovered. You should:",
    "opts": [
     "Let both patients show up and sort it out",
     "Contact one patient immediately to reschedule and document the change",
     "Cancel both appointments",
     "Ignore it — providers handle it"
    ],
    "ans": 1
   },
   {
    "q": "For Cognitive Assessment appointments, you must confirm:",
    "opts": [
     "That the patient has transportation",
     "An active order, covered diagnosis, and PA or eligibility if required before booking",
     "That the family member will attend",
     "The patient's pharmacy"
    ],
    "ans": 1
   },
   {
    "q": "A patient missed three consecutive appointments without canceling. You should:",
    "opts": [
     "Schedule them again without comment",
     "Document all no-shows, notify the provider, and follow the practice's no-show policy",
     "Remove them from the system",
     "Block all future appointments"
    ],
    "ans": 1
   },
   {
    "q": "When scheduling an infusion, site-of-care restrictions mean:",
    "opts": [
     "The infusion can be done anywhere",
     "Certain payers require infusions at specific approved locations — verify before booking",
     "The patient chooses the location",
     "The provider decides on the day of infusion"
    ],
    "ans": 1
   },
   {
    "q": "A Botox appointment is typically how long for chronic migraine?",
    "opts": [
     "15 minutes",
     "30–45 minutes",
     "2 hours",
     "5 minutes"
    ],
    "ans": 1
   },
   {
    "q": "The scheduler's role when a PA is still pending is:",
    "opts": [
     "Book the appointment anyway and hope it approves",
     "Do not schedule the procedure until PA is confirmed — only schedule office visits",
     "Cancel the appointment permanently",
     "Ask the patient to call the insurance"
    ],
    "ans": 1
   },
   {
    "q": "A patient calls asking about their test results. Schedulers should:",
    "opts": [
     "Look up the result and share it",
     "Route the call to the MA or provider — schedulers do not interpret or share clinical results",
     "Tell the patient to use the portal",
     "Document the call and not follow up"
    ],
    "ans": 1
   },
   {
    "q": "Same-day scheduling slots should be reserved for:",
    "opts": [
     "VIP patients only",
     "Urgent clinical needs as directed by the provider or triage protocol",
     "Walk-ins only",
     "Established patients with balances paid"
    ],
    "ans": 1
   }
  ]
 },
 "rfq": {
  "title": "Referrals & Records Management",
  "department": "Referrals & Records",
  "questions": [
   {
    "q": "Closed-loop referral tracking means:",
    "opts": [
     "The referral is sent and filed",
     "The referral is sent, appointment confirmed, and consult report received and documented",
     "The patient self-manages the referral",
     "Only tracked if the patient requests it"
    ],
    "ans": 1
   },
   {
    "q": "If a specialist's report has not been received within 2 weeks, you should:",
    "opts": [
     "Assume the visit did not happen",
     "Follow up with the specialist's office and document the attempt",
     "Send the patient a letter",
     "Wait until the next visit to ask the patient"
    ],
    "ans": 1
   },
   {
    "q": "VA referrals require which additional step?",
    "opts": [
     "Nothing different — same as standard referrals",
     "VA authorization or Community Care approval before the appointment",
     "The provider must call the VA directly",
     "A separate consent form from the patient"
    ],
    "ans": 1
   },
   {
    "q": "When faxing records to another provider, you must always include:",
    "opts": [
     "Only the last visit note",
     "A fax cover sheet with patient name, DOB, provider, and HIPAA confidentiality statement",
     "The patient's insurance card copy",
     "The full chart going back 10 years"
    ],
    "ans": 1
   },
   {
    "q": "Incoming referrals from other providers should be:",
    "opts": [
     "Faxed to the patient",
     "Entered into the scheduling system and documented within 1 business day",
     "Filed and reviewed end of week",
     "Given directly to provider without logging"
    ],
    "ans": 1
   },
   {
    "q": "A patient refuses a referral the provider ordered. You should:",
    "opts": [
     "Cancel and do nothing",
     "Document the refusal in the chart and notify the provider",
     "Send the referral anyway",
     "Call the specialist to explain"
    ],
    "ans": 1
   },
   {
    "q": "Which situation requires a STAT referral?",
    "opts": [
     "Annual wellness follow-up",
     "New onset unilateral vision loss or sudden severe headache",
     "Routine EMG for chronic neuropathy",
     "Elective cognitive testing"
    ],
    "ans": 1
   },
   {
    "q": "Consult reports received by fax should be:",
    "opts": [
     "Held at the fax machine until the provider asks",
     "Scanned into the patient chart and routed to the provider for review",
     "Mailed to the patient",
     "Saved to a shared drive only"
    ],
    "ans": 1
   },
   {
    "q": "For an HMO patient, before the referral visit you must verify:",
    "opts": [
     "The patient's pharmacy card",
     "A PCP referral number is on file and has not expired",
     "The Medicare supplement card",
     "The provider's NPI number"
    ],
    "ans": 1
   },
   {
    "q": "Referral documentation must be retained:",
    "opts": [
     "For 1 year",
     "Per record retention requirements for the duration of active care",
     "Only until the specialist visit is confirmed",
     "For 30 days after the referral is sent"
    ],
    "ans": 1
   },
   {
    "q": "An outgoing referral must include:",
    "opts": [
     "Only the patient's name and DOB",
     "Reason for referral, relevant clinical notes, insurance information, and ordering provider details",
     "Just the ICD-10 code",
     "Only the insurance card copy"
    ],
    "ans": 1
   },
   {
    "q": "After sending a referral, you should follow up if no appointment confirmation is received within:",
    "opts": [
     "6 months",
     "1 week to 10 business days depending on urgency",
     "30 days",
     "The patient confirms on their own"
    ],
    "ans": 1
   },
   {
    "q": "Medical records sent to another provider should be:",
    "opts": [
     "Faxed without a cover sheet to save time",
     "Accompanied by a HIPAA fax cover sheet and verified as received",
     "Emailed unencrypted",
     "Mailed only"
    ],
    "ans": 1
   },
   {
    "q": "When a specialist sends a consult report, it must be:",
    "opts": [
     "Filed alphabetically",
     "Uploaded to the patient chart and routed to the provider for review and signature",
     "Sent to billing only",
     "Mailed to the patient"
    ],
    "ans": 1
   },
   {
    "q": "An urgent referral for sudden-onset diplopia should be processed:",
    "opts": [
     "Same day or within 24 hours",
     "Within 2 weeks",
     "Within 30 days",
     "At the next team meeting"
    ],
    "ans": 0
   },
   {
    "q": "When a patient transfers their care to another provider, you must:",
    "opts": [
     "Send all records without authorization",
     "Obtain a signed release of information before sending any records",
     "Notify billing only",
     "Call the new provider directly without documentation"
    ],
    "ans": 1
   },
   {
    "q": "A referral sent to a non-participating (out-of-network) specialist for an HMO patient requires:",
    "opts": [
     "No special steps",
     "Prior authorization or plan approval before the visit",
     "Patient signature only",
     "A written letter from the provider"
    ],
    "ans": 1
   },
   {
    "q": "Referral tracking logs must include:",
    "opts": [
     "Only the date sent",
     "Date sent, specialist name, reason, appointment date, and date report received",
     "The patient's payment status",
     "Only the ICD-10 code"
    ],
    "ans": 1
   },
   {
    "q": "What is the correct action if a referral fax confirmation is not received?",
    "opts": [
     "Assume it went through",
     "Resend and call the receiving office to confirm receipt",
     "Wait for the patient to ask",
     "Cancel and reschedule"
    ],
    "ans": 1
   },
   {
    "q": "For release of records requests from attorneys (e.g., MVA cases), you must verify:",
    "opts": [
     "The attorney's business card",
     "A valid HIPAA-compliant authorization signed by the patient before releasing any records",
     "That the patient owes no balance",
     "The attorney's state bar number"
    ],
    "ans": 1
   }
  ]
 },
 "lbq": {
  "title": "Labs & Imaging Procedures",
  "department": "Labs & Imaging",
  "questions": [
   {
    "q": "A critical lab value must be communicated to the provider:",
    "opts": [
     "By end of business day",
     "Immediately — within minutes of receipt",
     "At the patient's next visit",
     "Only if the patient asks"
    ],
    "ans": 1
   },
   {
    "q": "Quest Diagnostics lab orders are entered:",
    "opts": [
     "On paper only",
     "Electronically through the EHR or requisition system with proper diagnosis codes",
     "By calling Quest directly",
     "By the patient at the lab"
    ],
    "ans": 1
   },
   {
    "q": "An MRI order must include:",
    "opts": [
     "Only the body part",
     "Clinical indication, body part, with/without contrast, and provider signature",
     "Just the patient name and DOB",
     "The patient's insurance ID only"
    ],
    "ans": 1
   },
   {
    "q": "A patient's eGFR is 25 mL/min. This is most relevant when ordering:",
    "opts": [
     "An EEG",
     "An MRI with contrast (gadolinium)",
     "A routine CBC",
     "An EMG"
    ],
    "ans": 1
   },
   {
    "q": "Abnormal but non-critical lab results should be:",
    "opts": [
     "Filed without action",
     "Routed to the provider for review with follow-up documented",
     "Called to the patient by front desk",
     "Deleted after 30 days"
    ],
    "ans": 1
   },
   {
    "q": "Outside lab results received by fax should be:",
    "opts": [
     "Left in the fax tray for the provider",
     "Scanned into the patient chart and routed to the provider for acknowledgment",
     "Called to the patient immediately",
     "Filed in a paper binder"
    ],
    "ans": 1
   },
   {
    "q": "Standing lab orders typically expire after:",
    "opts": [
     "30 days",
     "6 months to 1 year — check the order for expiration",
     "Never — they are permanent",
     "After the first result is received"
    ],
    "ans": 1
   },
   {
    "q": "Before an MRI, patients with pacemakers or metal implants require:",
    "opts": [
     "A referral to cardiology",
     "A specific safety screening questionnaire and provider/radiology approval",
     "No special steps",
     "A chest X-ray first"
    ],
    "ans": 1
   },
   {
    "q": "A patient reports they did not fast before a fasting lipid panel. You should:",
    "opts": [
     "Proceed anyway and not note it",
     "Notify the provider and reschedule or proceed only with provider approval of non-fasting draw",
     "Cancel all of today's labs",
     "Do the test and not document it"
    ],
    "ans": 1
   },
   {
    "q": "Critical values are defined as:",
    "opts": [
     "Any result outside the normal reference range",
     "Results so abnormal they may require immediate clinical intervention",
     "Results the provider has not reviewed yet",
     "Any result flagged yellow by the lab"
    ],
    "ans": 1
   },
   {
    "q": "When ordering a urinalysis for a controlled substance patient, the order must include:",
    "opts": [
     "Only the patient's name",
     "The clinical indication (e.g., monitoring for controlled substance compliance) and correct ICD-10 code",
     "Just the provider's signature",
     "The pharmacy NPI"
    ],
    "ans": 1
   },
   {
    "q": "An MRI brain with and without contrast requires the patient to:",
    "opts": [
     "Fast for 12 hours",
     "Complete a metal implant/pacemaker safety screening and renal function check if contrast is used",
     "Shave their head",
     "Bring a family member"
    ],
    "ans": 1
   },
   {
    "q": "A patient's TSH result comes back markedly elevated. This is most clinically relevant for:",
    "opts": [
     "Seizure management",
     "Cognitive impairment and neuropathy workup",
     "Migraine treatment",
     "ARIA monitoring"
    ],
    "ans": 1
   },
   {
    "q": "Labs ordered for Tysabri monitoring include:",
    "opts": [
     "Only a CBC",
     "LFTs, CBC, and JCV antibody index (every 6 months for TOUCH-enrolled patients)",
     "Just a metabolic panel",
     "Thyroid panel only"
    ],
    "ans": 1
   },
   {
    "q": "When a patient is claustrophobic and needs an MRI, you should:",
    "opts": [
     "Cancel the MRI order",
     "Notify the provider — they may order anxiolytic premedication or an open MRI",
     "Proceed without telling anyone",
     "Reschedule indefinitely"
    ],
    "ans": 1
   },
   {
    "q": "Vitamin D deficiency is monitored with which lab value?",
    "opts": [
     "Vitamin D2 only",
     "25-hydroxyvitamin D (25-OH Vitamin D)",
     "1,25-dihydroxyvitamin D only",
     "Calcium level only"
    ],
    "ans": 1
   },
   {
    "q": "An EMG result showing denervation and reinnervation patterns suggests:",
    "opts": [
     "A demyelinating process",
     "An axonal/neurogenic process such as radiculopathy or ALS",
     "Normal findings",
     "A myopathic process"
    ],
    "ans": 1
   },
   {
    "q": "Imaging ordered for a patient with new-onset seizures typically includes:",
    "opts": [
     "X-ray of the spine",
     "MRI brain with and without contrast as first-line",
     "CT chest only",
     "Ultrasound of the abdomen"
    ],
    "ans": 1
   },
   {
    "q": "When results are sent to a patient via the portal, you must confirm:",
    "opts": [
     "The patient has reviewed them before the provider does",
     "The provider has reviewed and released them before they are visible to the patient",
     "They are sent within 1 hour",
     "Billing has been notified"
    ],
    "ans": 1
   },
   {
    "q": "A requisition for an outside lab must include:",
    "opts": [
     "Only the test name",
     "Patient demographics, DOB, ICD-10 diagnosis codes, ordering provider's NPI, and insurance information",
     "Just the patient's member ID",
     "The pharmacy's NPI"
    ],
    "ans": 1
   }
  ]
 },
 "qiq": {
  "title": "Quality Improvement Principles",
  "department": "Quality Improvement",
  "questions": [
   {
    "q": "The first step in any quality improvement initiative is:",
    "opts": [
     "Implementing a solution",
     "Identifying and measuring the problem with data",
     "Writing a policy",
     "Training all staff immediately"
    ],
    "ans": 1
   },
   {
    "q": "When a staff error may have affected patient safety, it should be reported:",
    "opts": [
     "Only if the patient noticed",
     "Immediately through the practice's incident reporting process",
     "At the next staff meeting",
     "Only if obvious harm occurred"
    ],
    "ans": 1
   },
   {
    "q": "Patient satisfaction surveys are valuable because they:",
    "opts": [
     "Replace clinical quality measures",
     "Capture the patient experience that clinical data cannot fully reflect",
     "Are required for billing",
     "Are only useful for marketing"
    ],
    "ans": 1
   },
   {
    "q": "Incomplete visit notes found during a documentation audit most directly affect:",
    "opts": [
     "Staff morale",
     "Billing accuracy, compliance, and care continuity",
     "Number of new patients",
     "Practice marketing score"
    ],
    "ans": 1
   },
   {
    "q": "HEDIS measures are used to:",
    "opts": [
     "Track staff attendance",
     "Evaluate preventive care and chronic disease management performance",
     "Set scheduling templates",
     "Determine co-pay amounts"
    ],
    "ans": 1
   },
   {
    "q": "When a quality goal is not being met, the most appropriate response is:",
    "opts": [
     "Accept the current level",
     "Conduct a root cause analysis and implement an improvement plan",
     "Immediately discipline staff",
     "Eliminate the metric"
    ],
    "ans": 1
   },
   {
    "q": "Tracking staff training completion rates ensures:",
    "opts": [
     "All staff have badges",
     "All staff have the knowledge and skills required for their roles",
     "The schedule is filled",
     "Patient satisfaction scores are high"
    ],
    "ans": 1
   },
   {
    "q": "Peer review of clinical documentation serves to:",
    "opts": [
     "Find errors for disciplinary action",
     "Identify patterns and support provider improvement",
     "Replace the billing audit",
     "Satisfy external accreditation only"
    ],
    "ans": 1
   },
   {
    "q": "Which is a leading indicator of quality in a neurology practice?",
    "opts": [
     "Number of parking spaces",
     "Rate of follow-up after abnormal test results",
     "Staff break schedules",
     "Number of fax machines"
    ],
    "ans": 1
   },
   {
    "q": "Continuous quality improvement (CQI) is best described as:",
    "opts": [
     "A one-time annual project",
     "An ongoing cycle of measuring, analyzing, improving, and monitoring",
     "A single department's responsibility",
     "A requirement only for hospitals"
    ],
    "ans": 1
   },
   {
    "q": "A PDSA cycle stands for:",
    "opts": [
     "Plan, Do, Study, Act",
     "Prepare, Deploy, Sustain, Analyze",
     "Process, Document, Submit, Audit",
     "Prioritize, Delegate, Supervise, Assess"
    ],
    "ans": 0
   },
   {
    "q": "When a near-miss event occurs (an error caught before reaching the patient), it should be:",
    "opts": [
     "Ignored since no harm was done",
     "Reported and analyzed — near-misses reveal system vulnerabilities",
     "Reported only if the patient was informed",
     "Discussed informally and dropped"
    ],
    "ans": 1
   },
   {
    "q": "Provider documentation turnaround time is important for quality because:",
    "opts": [
     "It affects staff morale only",
     "Late notes delay billing, referrals, and care coordination",
     "It is required by state law only",
     "It only matters for Medicare patients"
    ],
    "ans": 1
   },
   {
    "q": "A fishbone (Ishikawa) diagram is used to:",
    "opts": [
     "Map the patient care journey",
     "Identify root causes of a problem",
     "Track staff attendance",
     "Measure patient satisfaction"
    ],
    "ans": 1
   },
   {
    "q": "No-show rate is a quality metric because:",
    "opts": [
     "It shows how busy the practice is",
     "High no-show rates indicate access barriers, follow-up gaps, and revenue loss",
     "It determines provider pay",
     "It is required for accreditation only"
    ],
    "ans": 1
   },
   {
    "q": "Before implementing a new workflow change, staff should receive:",
    "opts": [
     "No notice — changes should be immediate",
     "Clear training, written instructions, and a go-live date communicated in advance",
     "An email only",
     "A verbal announcement at a meeting"
    ],
    "ans": 1
   },
   {
    "q": "Patient complaint resolution should be:",
    "opts": [
     "Handled only by the office manager",
     "Acknowledged within 1 business day, investigated, and documented with a resolution plan",
     "Ignored if the patient doesn't follow up",
     "Forwarded to the provider only"
    ],
    "ans": 1
   },
   {
    "q": "Benchmarking in healthcare quality means:",
    "opts": [
     "Setting arbitrary goals",
     "Comparing your practice's performance to industry standards or top performers",
     "Only tracking internal data",
     "Competing with neighboring practices"
    ],
    "ans": 1
   },
   {
    "q": "Documentation of a quality improvement project must include:",
    "opts": [
     "Only the outcome",
     "Problem identified, baseline data, intervention, timeline, outcome, and next steps",
     "Just the staff involved",
     "The financial cost only"
    ],
    "ans": 1
   },
   {
    "q": "Reducing medication errors in the office is best achieved through:",
    "opts": [
     "Trusting experienced staff to catch errors",
     "Standardized double-check protocols, clear labeling, and consistent workflows",
     "Only disciplining staff who make errors",
     "Reducing the number of medications prescribed"
    ],
    "ans": 1
   }
  ]
 },
 "ifq": {
  "title": "Infusion Therapy Procedures",
  "department": "Infusions",
  "questions": [
   {
    "q": "Ocrevus premedication protocol requires which three medications?",
    "opts": [
     "Aspirin, Prednisone, and Zofran",
     "Tylenol 650mg PO + Benadryl 50mg PO + Solu-Medrol 125mg IV",
     "Tylenol, Ibuprofen, and Benadryl",
     "Decadron, Zofran, and Benadryl"
    ],
    "ans": 1
   },
   {
    "q": "The correct J-code for Tysabri is:",
    "opts": [
     "J2350",
     "J2930",
     "J2323",
     "J3590"
    ],
    "ans": 2
   },
   {
    "q": "The correct J-code for Ocrevus is:",
    "opts": [
     "J3590",
     "J2323",
     "J2350",
     "J2930"
    ],
    "ans": 2
   },
   {
    "q": "Before scheduling a first Ocrevus infusion, required labs include:",
    "opts": [
     "Only a CBC",
     "IgM, IgG, HBV, HCV, CBC, CMP, and VZV",
     "Just a metabolic panel",
     "Thyroid panel and lipids"
    ],
    "ans": 1
   },
   {
    "q": "Tysabri requires enrollment in which mandatory safety program?",
    "opts": [
     "REMS",
     "TOUCH",
     "IPLEDGE",
     "BCYRFI"
    ],
    "ans": 1
   },
   {
    "q": "For a new Ocrevus patient, the first two doses are given as:",
    "opts": [
     "600mg every 6 months from initiation",
     "300mg and 300mg separated by 2 weeks, then 600mg every 6 months",
     "300mg once, then 600mg at 6 months",
     "600mg and 600mg separated by 2 weeks"
    ],
    "ans": 1
   },
   {
    "q": "Solu-Medrol infusion billing uses which codes?",
    "opts": [
     "J2323 and 96365",
     "J2930 for the drug + 96365 first hour + 96366 each additional hour",
     "J0585 only",
     "J2350 and 96413"
    ],
    "ans": 1
   },
   {
    "q": "Which infusion center does NOT accept MPC, Medicare, or Medicaid?",
    "opts": [
     "Meritus",
     "Hagerstown Infusion Center",
     "Antietam",
     "Schwab/WMHS"
    ],
    "ans": 1
   },
   {
    "q": "Home infusion orders for Option Care should be faxed to:",
    "opts": [
     "301-797-7600",
     "833-445-4155 (Kilduff fax)",
     "410-633-9076",
     "304-597-1302"
    ],
    "ans": 1
   },
   {
    "q": "Before an infusion appointment, the provider must have signed:",
    "opts": [
     "Only a verbal order",
     "A written order with diagnosis, drug, dose, rate, frequency, and relevant labs reviewed",
     "Just the patient's consent form",
     "A referral to the infusion center"
    ],
    "ans": 1
   },
   {
    "q": "Ocrevus is indicated for:",
    "opts": [
     "Relapsing and primary progressive MS",
     "Alzheimer's disease only",
     "Migraine prevention",
     "Parkinson's disease"
    ],
    "ans": 0
   },
   {
    "q": "Tysabri infusions are given every:",
    "opts": [
     "2 weeks",
     "4 weeks (every 28 days)",
     "6 weeks",
     "12 weeks"
    ],
    "ans": 1
   },
   {
    "q": "Before every Tysabri infusion, the prescriber and infusion site must verify:",
    "opts": [
     "The patient's pharmacy plan",
     "Active TOUCH enrollment for both prescriber and infusion site, and current JCV index",
     "The patient's primary care provider",
     "The patient's allergies only"
    ],
    "ans": 1
   },
   {
    "q": "Leqembi IV is dosed at:",
    "opts": [
     "5 mg/kg every 2 weeks",
     "10 mg/kg every 2 weeks",
     "15 mg/kg monthly",
     "10 mg/kg monthly"
    ],
    "ans": 1
   },
   {
    "q": "ARIA stands for:",
    "opts": [
     "Amyloid Related Imaging Abnormalities",
     "Autoimmune Reactive Inflammatory Arthritis",
     "Anti-REMS Infusion Assessment",
     "Alzheimer's Registry Imaging Analysis"
    ],
    "ans": 0
   },
   {
    "q": "The J-code for Ocrevus (ocrelizumab) is:",
    "opts": [
     "J2350",
     "J2930",
     "J2323",
     "J0174"
    ],
    "ans": 0
   },
   {
    "q": "An infusion reaction during Ocrevus administration requires:",
    "opts": [
     "Stopping the infusion and calling EMS immediately",
     "Slowing or stopping the infusion per protocol and notifying the provider — do not restart without authorization",
     "Continuing at the same rate",
     "Asking the patient to drink water and continue"
    ],
    "ans": 1
   },
   {
    "q": "Home infusion requires a written order that includes:",
    "opts": [
     "Only the drug name",
     "Drug, dose, rate, frequency, diagnosis, and provider signature",
     "Just the patient's address",
     "The insurance ID only"
    ],
    "ans": 1
   },
   {
    "q": "MRI monitoring for Leqembi is required:",
    "opts": [
     "Only if ARIA symptoms appear",
     "Before the 3rd, 5th, 7th, and 14th infusions as scheduled, plus any time ARIA is suspected",
     "Annually",
     "Monthly for all patients"
    ],
    "ans": 1
   },
   {
    "q": "When scheduling a new Ocrevus patient, the first two infusions are separated by:",
    "opts": [
     "4 weeks",
     "2 weeks",
     "6 months",
     "1 month"
    ],
    "ans": 1
   }
  ]
 },
 "blq": {
  "title": "Medical Billing & Coding",
  "department": "Billing",
  "questions": [
   {
    "q": "Which modifier indicates a service was performed bilaterally?",
    "opts": [
     "-25",
     "-50",
     "-59",
     "-76"
    ],
    "ans": 1
   },
   {
    "q": "ICD-10-CM codes are used for:",
    "opts": [
     "Procedure billing",
     "Diagnosis coding",
     "Modifier application",
     "NPI identification"
    ],
    "ans": 1
   },
   {
    "q": "Timely filing for Medicare claims is:",
    "opts": [
     "30 days",
     "60 days",
     "12 months (1 year) from date of service",
     "90 days"
    ],
    "ans": 2
   },
   {
    "q": "An EOB (Explanation of Benefits) tells you:",
    "opts": [
     "The patient's clinical history",
     "What insurance paid, what was adjusted, and what the patient owes",
     "The provider's tax ID",
     "The NPI of the ordering physician"
    ],
    "ans": 1
   },
   {
    "q": "When a patient has both Medicare and Medicaid, Medicare is:",
    "opts": [
     "The secondary payer",
     "The primary payer",
     "Not billed — Medicaid covers everything",
     "Billed only for inpatient services"
    ],
    "ans": 1
   },
   {
    "q": "A claim is denied CO-4 (procedure inconsistent with modifier). You should:",
    "opts": [
     "Write off the balance",
     "Review the modifier used and resubmit with correction",
     "Appeal without reviewing",
     "Call the patient"
    ],
    "ans": 1
   },
   {
    "q": "The prior authorization number on a claim belongs in:",
    "opts": [
     "Box 19 (comments)",
     "Box 23 (prior authorization number)",
     "Box 11 (insured policy number)",
     "Box 32 (service facility)"
    ],
    "ans": 1
   },
   {
    "q": "Coordination of benefits (COB) applies when:",
    "opts": [
     "A patient has only Medicare",
     "A patient has two or more insurance plans",
     "A patient owes a co-pay",
     "A claim is denied"
    ],
    "ans": 1
   },
   {
    "q": "E/M code selection is currently based on:",
    "opts": [
     "Only the length of the visit",
     "Medical decision-making or total provider time per current AMA guidelines",
     "The diagnosis code",
     "The number of prescriptions written"
    ],
    "ans": 1
   },
   {
    "q": "Modifier -25 is used when:",
    "opts": [
     "A procedure is performed bilaterally",
     "A significant, separately identifiable E/M service is performed the same day as a procedure",
     "A service is repeated by the same provider",
     "A service is unrelated to the primary diagnosis"
    ],
    "ans": 1
   },
   {
    "q": "CPT 64616 for cervical Botox requires which modifier because it is a bilateral procedure?",
    "opts": [
     "-25",
     "-50",
     "-59",
     "-76"
    ],
    "ans": 1
   },
   {
    "q": "A claim submitted more than 12 months after the date of service to Medicare is called:",
    "opts": [
     "A late claim — may be rejected for timely filing",
     "An amended claim",
     "A crossover claim",
     "A secondary claim"
    ],
    "ans": 0
   },
   {
    "q": "The NPI (National Provider Identifier) on a claim identifies:",
    "opts": [
     "The insurance plan",
     "The rendering provider",
     "The patient",
     "The billing software"
    ],
    "ans": 1
   },
   {
    "q": "When a patient's insurance changes mid-year, billing must:",
    "opts": [
     "Continue billing the old insurance",
     "Update the insurance in the EHR and verify new coverage before billing the new plan",
     "Bill both plans simultaneously",
     "Ask the patient to pay out-of-pocket"
    ],
    "ans": 1
   },
   {
    "q": "A remittance advice (RA) from Medicare showing CO-97 means:",
    "opts": [
     "The claim was approved",
     "The service was bundled into another service already paid — cannot bill separately",
     "The provider is not enrolled",
     "The patient's deductible was not met"
    ],
    "ans": 1
   },
   {
    "q": "J-code J0585 is used for:",
    "opts": [
     "Tysabri (natalizumab)",
     "Botox (onabotulinumtoxinA) per unit",
     "Ocrevus (ocrelizumab)",
     "Leqembi (lecanemab)"
    ],
    "ans": 1
   },
   {
    "q": "Medicaid is always billed:",
    "opts": [
     "First, before Medicare",
     "Last — as the payer of last resort after all other insurances",
     "Simultaneously with Medicare",
     "Only for pharmacy claims"
    ],
    "ans": 1
   },
   {
    "q": "A provider performs an E/M visit AND a Botox injection the same day. To separately bill the E/M, you must use:",
    "opts": [
     "Modifier -50",
     "-25 on the E/M code",
     "Modifier -59 on the injection",
     "No modifier needed"
    ],
    "ans": 1
   },
   {
    "q": "The JW modifier is used for:",
    "opts": [
     "Bilateral procedures",
     "Discarded drug from a single-dose vial",
     "A service performed in a different location",
     "A repeat procedure by the same provider"
    ],
    "ans": 1
   },
   {
    "q": "Place of service code 11 on a CMS-1500 form indicates:",
    "opts": [
     "Hospital outpatient",
     "Office",
     "Inpatient hospital",
     "Infusion center"
    ],
    "ans": 1
   }
  ]
 },
 "paq": {
  "title": "Prior Authorization Workflows",
  "department": "Prior Authorization",
  "questions": [
   {
    "q": "CoverMyMeds is primarily used for:",
    "opts": [
     "Scheduling infusions",
     "Submitting electronic prior authorizations for medications",
     "Verifying insurance eligibility",
     "Processing copay cards"
    ],
    "ans": 1
   },
   {
    "q": "CGRP medications typically require documented failure of how many oral preventive medications first?",
    "opts": [
     "One",
     "Two",
     "Three",
     "Four"
    ],
    "ans": 1
   },
   {
    "q": "When a PA is denied, the next step should be:",
    "opts": [
     "Accept the denial and prescribe an alternative",
     "File an appeal with supporting clinical documentation",
     "Notify the patient they cannot receive the medication",
     "Wait 90 days and resubmit the same request"
    ],
    "ans": 1
   },
   {
    "q": "Botox PA for chronic migraine requires documentation of:",
    "opts": [
     "At least 10 headache days per month",
     "15 or more headache days per month for 3+ months with 8+ days meeting migraine criteria",
     "Any headache complaint",
     "Failure of one preventive medication"
    ],
    "ans": 1
   },
   {
    "q": "Tysabri requires which special program enrollment for ongoing PA?",
    "opts": [
     "REMS",
     "TOUCH Prescribing Program",
     "IPLEDGE",
     "No special enrollment required"
    ],
    "ans": 1
   },
   {
    "q": "WV Medicaid has a specific rule for CGRP medications requiring:",
    "opts": [
     "A letter of medical necessity only",
     "A 90-day trial of a preferred preventive agent before CGRP approval",
     "Pre-approval from the state health department",
     "Quarterly lab monitoring"
    ],
    "ans": 1
   },
   {
    "q": "Ocrevus authorizations typically need to be renewed every:",
    "opts": [
     "3 months",
     "6 months",
     "12 months",
     "24 months"
    ],
    "ans": 1
   },
   {
    "q": "Step therapy means:",
    "opts": [
     "The patient takes medication in divided doses",
     "The patient must try and fail preferred medications before the requested drug is approved",
     "The dose is increased gradually",
     "The provider must complete a step-by-step form"
    ],
    "ans": 1
   },
   {
    "q": "After a PA is approved, the authorization number must be documented:",
    "opts": [
     "Only in the PA log",
     "In the patient chart — including auth number, effective dates, units/quantity approved, and drug source",
     "On a sticky note at the front desk",
     "In billing only"
    ],
    "ans": 1
   },
   {
    "q": "Straight Maryland Medicaid CGRP PAs are submitted via:",
    "opts": [
     "CoverMyMeds only",
     "Paper PA form submitted by fax",
     "Online payer portal only",
     "Phone call to the plan"
    ],
    "ans": 1
   },
   {
    "q": "When should a PA be initiated for a specialty medication?",
    "opts": [
     "After the prescription is already sent to the pharmacy",
     "Before the prescription is sent — ideally at or immediately after the patient encounter",
     "Only after a denial",
     "When the patient calls to ask about it"
    ],
    "ans": 1
   },
   {
    "q": "A PA for Botox chronic migraine typically needs to be renewed every:",
    "opts": [
     "3 months",
     "12 months (annually)",
     "6 months",
     "Every infusion visit"
    ],
    "ans": 1
   },
   {
    "q": "Which document most commonly supports a PA for a biologic or specialty medication?",
    "opts": [
     "The patient's pharmacy card",
     "A letter of medical necessity from the provider, with clinical diagnosis, failed therapies, and rationale",
     "The front desk intake form",
     "The patient's insurance card only"
    ],
    "ans": 1
   },
   {
    "q": "When a PA requires a peer-to-peer review, this means:",
    "opts": [
     "A billing specialist calls the insurer",
     "The prescribing provider speaks directly with the insurance's medical reviewer",
     "The MA submits additional documentation",
     "A supervisor escalates the appeal"
    ],
    "ans": 1
   },
   {
    "q": "Tepezza (teprotumumab) requires documentation of:",
    "opts": [
     "Chronic migraine diagnosis",
     "Active thyroid eye disease (TED) diagnosis with clinical severity criteria",
     "Multiple sclerosis diagnosis",
     "Alzheimer's disease diagnosis"
    ],
    "ans": 1
   },
   {
    "q": "If a PA is approved but the patient's insurance changes before treatment starts, you must:",
    "opts": [
     "Use the existing authorization",
     "Verify coverage with the new plan and obtain a new authorization — the old one may not transfer",
     "Ask the patient to appeal",
     "Proceed and deal with denial after the fact"
    ],
    "ans": 1
   },
   {
    "q": "CGRP antagonists (e.g., Aimovig, Ajovy, Emgality) generally require documentation of:",
    "opts": [
     "Any headache diagnosis",
     "15+ headache days/month for 3+ months and failure of oral preventive medications",
     "A single migraine episode",
     "Only the provider's statement"
    ],
    "ans": 1
   },
   {
    "q": "An authorization approved for 'medical benefit' means the drug will be billed through:",
    "opts": [
     "Pharmacy (Part D)",
     "Medical insurance (Part B for Medicare) — not pharmacy/PBM",
     "Either benefit equally",
     "The patient's secondary insurance only"
    ],
    "ans": 1
   },
   {
    "q": "After a PA is approved, the authorization details must be documented in the chart including:",
    "opts": [
     "Auth number only",
     "Auth number, approval date, expiration date, approved drug/dose/units, and approved location",
     "Just the approval date",
     "Only the insurance company's name"
    ],
    "ans": 1
   },
   {
    "q": "The term 'step therapy failure' on a PA form means:",
    "opts": [
     "The medication was given in steps",
     "The patient tried and failed required prior medications as documented in the chart",
     "The provider submitted the form in steps",
     "The insurer denied the first step"
    ],
    "ans": 1
   }
  ]
 },
 "cmq": {
  "title": "Care Management Programs",
  "department": "Care Management",
  "questions": [
   {
    "q": "CCM (Chronic Care Management) is billed for patients with:",
    "opts": [
     "Any single chronic condition",
     "Two or more chronic conditions expected to last at least 12 months or until death",
     "Only diabetes",
     "Any patient over age 65"
    ],
    "ans": 1
   },
   {
    "q": "RPM stands for:",
    "opts": [
     "Remote Patient Monitoring",
     "Rapid Protocol Management",
     "Referral Processing Module",
     "Regional Practice Model"
    ],
    "ans": 0
   },
   {
    "q": "A CCM care plan must be:",
    "opts": [
     "Created once at enrollment and never changed",
     "Reviewed and updated at least annually or when the patient's condition changes",
     "Kept only in paper format",
     "Signed by the PCP only"
    ],
    "ans": 1
   },
   {
    "q": "Patient consent for CCM enrollment must be:",
    "opts": [
     "Obtained verbally and not documented",
     "Documented in the medical record including what was explained",
     "Obtained only if the patient has Medicare",
     "Renewed every 30 days"
    ],
    "ans": 1
   },
   {
    "q": "The minimum monthly clinical staff time required to bill CCM (99490) is:",
    "opts": [
     "10 minutes",
     "20 minutes",
     "30 minutes",
     "60 minutes"
    ],
    "ans": 1
   },
   {
    "q": "TCM (Transitional Care Management) applies after:",
    "opts": [
     "A patient misses an appointment",
     "A patient is discharged from a hospital, SNF, or other inpatient setting",
     "A new chronic diagnosis is made",
     "A medication change"
    ],
    "ans": 1
   },
   {
    "q": "BHI (Behavioral Health Integration) is appropriate for patients with:",
    "opts": [
     "Only physical diagnoses",
     "Behavioral or mental health conditions managed in the specialty setting",
     "Patients enrolled in CCM only",
     "Patients who request therapy referrals"
    ],
    "ans": 1
   },
   {
    "q": "PCM (Principal Care Management) differs from CCM in that it:",
    "opts": [
     "Requires two chronic conditions",
     "Focuses on a single high-risk condition requiring complex management",
     "Is only for Medicare patients",
     "Does not require a care plan"
    ],
    "ans": 1
   },
   {
    "q": "When a CCM-enrolled patient is hospitalized, you should:",
    "opts": [
     "Automatically disenroll them",
     "Suspend CCM billing for that month — Medicare cannot be billed for both simultaneously",
     "Continue billing normally",
     "Transfer the care plan to the hospital"
    ],
    "ans": 1
   },
   {
    "q": "RPM data (e.g., blood pressure readings) should be reviewed:",
    "opts": [
     "Only at the annual visit",
     "Per the monitoring protocol — typically within 2 business days of data receipt",
     "Weekly by front desk",
     "Monthly by billing"
    ],
    "ans": 1
   },
   {
    "q": "The CPT code for standard CCM (20 minutes clinical staff time per month) is:",
    "opts": [
     "99490",
     "99491",
     "99487",
     "99439"
    ],
    "ans": 0
   },
   {
    "q": "A CCM patient must be informed of and consent to:",
    "opts": [
     "Nothing — CCM is automatic for eligible patients",
     "The program, the monthly fee, their right to disenroll at any time, and what services are included",
     "Only the cost",
     "The care plan contents only"
    ],
    "ans": 1
   },
   {
    "q": "RPM requires the clinical staff to review data for a minimum of how many days per month to bill?",
    "opts": [
     "7 days",
     "16 days",
     "10 days",
     "30 days"
    ],
    "ans": 1
   },
   {
    "q": "TCM (Transitional Care Management) requires a face-to-face visit within:",
    "opts": [
     "30 days of discharge",
     "7 business days for high-complexity or 14 calendar days for moderate-complexity",
     "60 days",
     "The next scheduled visit"
    ],
    "ans": 1
   },
   {
    "q": "Which patients are typically NOT eligible for CCM?",
    "opts": [
     "Patients with diabetes and hypertension",
     "Patients with only one acute, self-resolving condition",
     "Patients with Alzheimer's disease and depression",
     "Patients with MS and chronic pain"
    ],
    "ans": 1
   },
   {
    "q": "BHI (Behavioral Health Integration) codes require the behavioral health care manager to:",
    "opts": [
     "See the patient independently",
     "Work as part of the treating team under the direction of the billing provider",
     "Submit claims separately",
     "Only document phone calls"
    ],
    "ans": 1
   },
   {
    "q": "CCM time must be documented with:",
    "opts": [
     "A general note that CCM was performed",
     "The date, activity, staff name, and time spent — each contact documented separately",
     "Only the total monthly minutes",
     "A provider signature only"
    ],
    "ans": 1
   },
   {
    "q": "A CCM-enrolled patient who is admitted to a SNF:",
    "opts": [
     "Continues to generate billable CCM time",
     "Suspends CCM billing for that month — Medicare prohibits concurrent billing",
     "Is automatically disenrolled",
     "Should be billed under TCM instead"
    ],
    "ans": 1
   },
   {
    "q": "PCM (Principal Care Management) requires the condition being managed to be:",
    "opts": [
     "Any chronic condition",
     "A single high-risk chronic condition with expected 3+ months duration requiring complex management",
     "Two or more chronic conditions",
     "A behavioral health condition only"
    ],
    "ans": 1
   },
   {
    "q": "The goal of care management programs in a neurology practice is:",
    "opts": [
     "To reduce provider visits",
     "To proactively monitor and coordinate care for complex patients between office visits, reducing hospitalizations",
     "To replace face-to-face care",
     "To manage billing only"
    ],
    "ans": 1
   }
  ]
 },
 "cgq": {
  "title": "Cognitive Assessment Procedures",
  "department": "Cognitive Assessment",
  "questions": [
   {
    "q": "MoCA stands for:",
    "opts": [
     "Memory Orientation and Cognitive Assessment",
     "Montreal Cognitive Assessment",
     "Medical Office Cognitive Analysis",
     "Maryland Outpatient Cognitive Assessment"
    ],
    "ans": 1
   },
   {
    "q": "A patient scores 21/30 on the MoCA. This falls in the range of:",
    "opts": [
     "Normal cognition (26-30)",
     "Mild cognitive impairment (18-25)",
     "Moderate dementia (10-17)",
     "Severe dementia (below 10)"
    ],
    "ans": 1
   },
   {
    "q": "The Mini-Cog test consists of:",
    "opts": [
     "10 orientation questions",
     "A 3-word recall and a clock-drawing test",
     "A 30-item questionnaire",
     "Blood draw and MRI"
    ],
    "ans": 1
   },
   {
    "q": "Cognitive assessment results are PHI and must be:",
    "opts": [
     "Shared with the employer upon request",
     "Protected under HIPAA; only shared per standard privacy rules and patient authorization",
     "Posted in the waiting room chart",
     "Shared with all family members automatically"
    ],
    "ans": 1
   },
   {
    "q": "Medicare covers cognitive assessment as part of:",
    "opts": [
     "Every office visit at no charge",
     "The Annual Wellness Visit or when medically indicated with documented symptoms",
     "Only once per lifetime",
     "Only for patients with a confirmed dementia diagnosis"
    ],
    "ans": 1
   },
   {
    "q": "Documentation of a cognitive assessment must include:",
    "opts": [
     "Only the total score",
     "The test used, score, cooperation level, language/education adjustments, and provider interpretation",
     "Only the provider's clinical impression",
     "Just the date of testing"
    ],
    "ans": 1
   },
   {
    "q": "Which insurance plans most commonly require pre-authorization for neuropsychological testing?",
    "opts": [
     "Medicare",
     "Most commercial/private insurance plans",
     "Medicaid only",
     "No insurances require PA for cognitive testing"
    ],
    "ans": 1
   },
   {
    "q": "After cognitive testing, results should be discussed with the patient by:",
    "opts": [
     "Front desk staff at check-out",
     "The ordering provider in a dedicated counseling or follow-up visit",
     "The MA who administered the test",
     "Any available staff member"
    ],
    "ans": 1
   },
   {
    "q": "The MMSE primarily assesses:",
    "opts": [
     "Emotional regulation and mood",
     "Orientation, attention, recall, language, and visuospatial ability",
     "Reaction time and motor speed",
     "Pain and sensory thresholds"
    ],
    "ans": 1
   },
   {
    "q": "Cognitive testing is most appropriate for patients presenting with:",
    "opts": [
     "Only patients over age 80",
     "Memory complaints, confusion, functional decline, or suspected dementia/MCI",
     "Headache only",
     "Any patient who requests it regardless of clinical indication"
    ],
    "ans": 1
   },
   {
    "q": "Which test is validated for detecting cognitive impairment in patients with less than 12 years of education?",
    "opts": [
     "MoCA with no adjustment",
     "MMSE — though education adjustments may apply; the SLUMS was also designed with education norms",
     "CDR only",
     "Mini-Cog exclusively"
    ],
    "ans": 1
   },
   {
    "q": "Under Medicare, Cognitive Assessment (CA) as a standalone billable service typically uses which CPT code?",
    "opts": [
     "99213",
     "96132 (neuropsychological testing) or per provider documentation — confirm with billing",
     "99483 for the cognitive assessment visit",
     "99490"
    ],
    "ans": 1
   },
   {
    "q": "Staff may never share a cognitive assessment result with:",
    "opts": [
     "The patient",
     "The ordering provider",
     "An unauthorized third party without patient consent",
     "A caregiver with documented patient authorization"
    ],
    "ans": 2
   },
   {
    "q": "Which insurance plans typically DO NOT require PA for cognitive assessment?",
    "opts": [
     "Commercial plans",
     "Medicare (standard) — CA is covered when medically indicated without PA in most cases",
     "Medicaid",
     "All require PA"
    ],
    "ans": 1
   },
   {
    "q": "A patient with a language barrier undergoing cognitive testing should:",
    "opts": [
     "Take the test in English regardless",
     "Have testing performed by a qualified clinician using a validated version in the patient's language or with a certified medical interpreter",
     "Have a family member translate",
     "Skip the test"
    ],
    "ans": 1
   },
   {
    "q": "The CDR (Clinical Dementia Rating) global score of 1 indicates:",
    "opts": [
     "Normal cognition",
     "Mild dementia",
     "Moderate dementia",
     "Severe dementia"
    ],
    "ans": 1
   },
   {
    "q": "For MVA patients at Mir Neurology:",
    "opts": [
     "Full cognitive assessment may be performed",
     "Full CA is NOT performed — MMSE (paper test) is permitted",
     "No cognitive testing is allowed",
     "Only digital testing is allowed"
    ],
    "ans": 1
   },
   {
    "q": "Staff should describe the list of patients due for cognitive assessment as:",
    "opts": [
     "The CA list",
     "The list of patients with covered Dx for CA, or the list of patients due for repeat CA",
     "The dementia list",
     "The memory patient list"
    ],
    "ans": 1
   },
   {
    "q": "A patient who had an abnormal CA result 6+ months ago should be on:",
    "opts": [
     "The standard follow-up list only",
     "A separate tracking list for patients with abnormal CA due for follow-up",
     "No additional tracking",
     "The discharge list"
    ],
    "ans": 1
   },
   {
    "q": "Medicaid patients requiring cognitive assessment:",
    "opts": [
     "Do not need PA",
     "Require PA across all Medicaid managed care plans (MD, WV, and other states) — MMSE only if no PA is on file",
     "Are automatically covered",
     "Are seen as self-pay"
    ],
    "ans": 1
   }
  ]
 }
};
