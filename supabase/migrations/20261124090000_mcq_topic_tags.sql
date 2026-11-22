-- Topic tags: mark one part of a chapter so a page can test just that part
-- (first use: ICT "কমিউনিকেশন সিস্টেম ও নেটওয়ার্কিং" → network topologies and the cables they use).
--  * topic is optional; untagged questions are unaffected.
--  * Visitors may read the tag (needed to filter by it) together with the public columns granted in
--    20261118120000_mcq_bank.sql; source, source_note, status and reviewer columns stay private.
--  * Visitors may read unverified AI drafts of exactly this ICT tag (the page warns they are AI drafts).
--    Rejected questions are never readable; permissive policies are OR-ed with the existing ones.
ALTER TABLE public.mcq_questions
  ADD COLUMN topic text CHECK (topic IS NULL OR topic ~ '^[a-z0-9-]{2,40}$');
CREATE INDEX mcq_questions_subject_topic_idx ON public.mcq_questions (subject, topic) WHERE topic IS NOT NULL;
GRANT SELECT (topic) ON public.mcq_questions TO anon, authenticated;
CREATE POLICY mcq_questions_public_read_ict_topology_drafts ON public.mcq_questions FOR SELECT TO anon, authenticated
  USING (subject = 'ict' AND topic = 'network-topology-cable' AND status = 'draft');
