# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker (Linear).

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

## Additional labels (project-specific)

| Label | Meaning |
|-------|---------|
| `blocked` | Work cannot proceed due to external dependency |
| `in-progress` | Actively being worked on |
| `review-needed` | Awaiting code review |
| `design-review` | Requires design/UX review |
| `security` | Security-related issue or fix |
| `performance` | Performance optimization |
| `tech-debt` | Technical debt / refactoring |
| `documentation` | Documentation updates needed |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use in GitLab and Linear.