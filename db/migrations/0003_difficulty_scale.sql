-- Urgency and difficulty move to 1, 2, 5, 10.
-- Tasks were 1–5: 3 and 4 become 5, and 5 becomes 10. Project days were 1, 3, 5, 10: 3 becomes 2.
-- Run once, before the app writes any values on the new scale.

update tasks set difficulty = case difficulty when 3 then 5 when 4 then 5 when 5 then 10 else difficulty end
where difficulty in (3, 4, 5);

update backlog set difficulty = case difficulty when 3 then 5 when 4 then 5 when 5 then 10 else difficulty end
where difficulty in (3, 4, 5);

update project_days set difficulty = 2 where difficulty = 3;
update project_days set urgency = 2 where urgency = 3;

alter table tasks add constraint tasks_difficulty_scale check (difficulty in (1, 2, 5, 10));
alter table backlog add constraint backlog_difficulty_scale check (difficulty in (1, 2, 5, 10));
alter table project_days add constraint project_days_difficulty_scale check (difficulty in (1, 2, 5, 10));
alter table project_days add constraint project_days_urgency_scale check (urgency in (1, 2, 5, 10));
