import Breadcrumbs from '@/components/Breadcrumbs';
import { companyName, registeredOffice, registration } from '@/lib/company';
import { getBreadcrumbSchema, getSEOTags } from '@/lib/seo';

export const metadata = getSEOTags({
  title: `Privacy Policy | ${companyName}`,
  description: "Privacy policy for william-purnell.com and contact form enquiries.",
  canonicalUrlRelative: "/privacy",
});

export default function Privacy() {
  return (
    <main className="min-h-screen bg-background-dark px-5 py-12 text-slate-100 sm:px-10">
      {getBreadcrumbSchema([
        { name: "Home", url: "https://www.william-purnell.com/" },
        { name: "Privacy Policy", url: "https://www.william-purnell.com/privacy" },
      ])}
      <article className="mx-auto max-w-4xl border border-white/10 bg-white/[0.04] p-6 md:p-8">
        <Breadcrumbs
          className="mb-8"
          items={[
            { href: "/", label: "Home" },
            { href: "/privacy", label: "Privacy Policy" },
          ]}
        />
        <h1 className="text-3xl font-semibold text-white">Privacy Policy</h1>
        <p className="mb-6 mt-3 text-sm text-slate-300">
          <strong className="text-white">Last updated</strong> 22 December 2026
        </p>

        <div className="space-y-8 text-slate-300">
          <section>
            <p>
              {companyName} is the data controller for personal information
              collected through this website. {registration} Our registered
              office is at {registeredOffice}.
            </p>
            <p className="mt-3">
              Where this policy uses “I” or “my”, it refers to William Purnell
              acting on behalf of {companyName}.
            </p>
          </section>

          {[
            ["1. Information We Collect", "When you use the contact form, we collect your name, email address, the service you require, and your message. Mailgun delivers your enquiry to my inbox and sends an acknowledgement. Google reCAPTCHA checks form interactions for abuse and may process device and network information."],
            ["2. How We Use Your Information", "The information you provide through the contact form is used solely to respond to your enquiry and schedule follow-up or discovery meetings. We do not use your information for marketing purposes."],
            ['3. Analytics', 'If you allow analytics, Google Analytics (including cookies) and Vercel Analytics measure visits, use of the drawing search demonstration and calculator, booking clicks, completed bookings and successful enquiries. The site saves your analytics choice in local storage. With consent, this tab also remembers an entry page category and recognised campaign in session storage to help attribute drawing search bookings. Demo search terms and calculator figures stay in your browser. Change your choice using Analytics settings. Declining analytics does not prevent booking or contacting me.'],
            ['4. Appointments and providers', 'Vercel hosts this site. Where the booking page displays Calendly, it processes scheduling details and provides its own cookie controls. For direct bookings I store your contact details, optional company, topic, timezone and appointment details in a booking database. Google Calendar and Meet handle invitations and calls. Mailgun sends confirmations, changes and reminders. Google reCAPTCHA helps prevent abuse. Providers may process technical information such as IP addresses.'],
            ['Optional call preparation', 'After booking, you can share a fictional drawing path, workflow steps or priorities, software, business context, time and cost estimates, goals, timing and budget information. Mailgun delivers these answers to my inbox so I can prepare for your call. The booking database records submission status and queues selected choices and figures until transfer to my CRM. Answers are excluded from the invitation and analytics. Please leave out real project names, client details and confidential information.'],
            ['Booking records', 'The scheduling service normally removes completed booking records from its database 30 days after the scheduled time. Unresolved issues may require longer retention. Email and calendar copies are separate. Keep your private management link confidential. Contact me to request a change or deletion.'],
            ['Enquiries and follow-up', 'When you contact me or book directly, I keep a private record in MongoDB Atlas, accessed through Vercel. It includes your name, email address, service category and, for bookings, your company if supplied, appointment changes and whether you completed call preparation. I use it to respond, prepare and follow up. Your message and meeting links stay out of this record. Mailgun sends me alerts without your contact details.'],
            ['Private call research', 'For new direct bookings I can use selected questionnaire choices and workload figures in my CRM. These can include your tools, priorities, budget range, timing, hourly cost, drawing formats and where information is stored. Custom text, paths and filenames are excluded from this transfer. I may record relevant information from company websites and public professional profiles, private research notes and my assessment of suitable services. I review the recommendations myself. The same three-month prospect retention period applies to this research and decision history.'],
            ['Discovery call notes', 'When a discovery call is recorded with permission in Fathom, I can match it to your booking by scheduled time, email and speaker. I approve each transcript individually to review relevant excerpts and write private notes on requirements, budget, decisions and next steps. The CRM keeps my reviewed notes and a recording reference under the same prospect retention period. It does not keep the transcript or send it to a separate AI service.'],
            ['Project delivery and support', 'If we work together, I use a private project record to manage agreed requirements, progress, support requests, costs and handover. I record the status of supplied files, service changes and access checks. Client project records are handled separately from unsuccessful enquiries.'],
            ['Client portal access and recovery', 'We use your work email to invite you to the client portal and verify your identity. We store sign-in and recovery information to protect your account. If you lose your passkey, William will call an authorised contact on a previously verified number and confirm access to the registered inbox before issuing a one-time recovery code.'],
            ['Document access after your service ends', 'After your service ends, you can still view and download documents shared with you in the portal for 60 days. After that, your portal access ends. This deadline applies to access only. It does not mean all your records are deleted.'],
            ['Preparing a quote', 'I use reviewed requirements, business details and pricing decisions to prepare private, versioned quotes. I keep an approval history. For signed agreements I record the signer’s name, signing date and a document reference in the CRM. I keep the signed copy separately in restricted Google Workspace storage. Unsuccessful prospect quotes follow the same three-month retention period as other enquiry records.'],
            ['How long I keep enquiry details', 'If we decide not to work together, I remove prospect contact details from my CRM three calendar months after our last activity. Paying client records are handled separately. Contact form details awaiting transfer are removed from the queue after delivery or expire after 30 days. You can contact me to request a copy, correction or deletion.'],
            ['Managing follow-ups', 'I record attendance, next steps, follow-up drafts and whether you replied to help me manage your enquiry. I review correspondence personally. My CRM does not import your mailbox or automatically send sales messages. These notes follow the same prospect retention period. I keep a separate record of opt-outs so I can respect your preference.'],
            ["5. Data Security", "We implement appropriate measures to keep your data secure. No method of transmission over the internet or electronic storage is completely secure, so absolute security cannot be guaranteed."],
            ["6. Your Rights", "You can request access to the personal data we hold about you or ask us to delete your personal data by contacting us through the contact page."],
            ["7. Changes to This Privacy Policy", "We may update this policy from time to time. Changes will be posted on this page with an updated date."],
            ["8. Contact Us", "If you have questions or concerns about this Privacy Policy, please contact us via the contact page."],
          ].map(([title, copy], index) => (
            <section key={title} className={index % 2 === 0 ? "max-w-3xl" : "ml-auto max-w-3xl lg:text-right"}>
              <h2 className="mb-3 text-2xl font-semibold text-white">{title}</h2>
              <p>{copy}</p>
            </section>
          ))}
        </div>
      </article>
    </main>
  );
}
