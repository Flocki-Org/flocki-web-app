# Decision on church organisation and software access

A Person can serve without a login. The church records membership through ministries and groups and appoints people to positions. Security roles collect permissions for using Flocki. Inheritance flows from those organisational records into access. Editing a security role or assigning it directly can never add a person to a team, a candidate list or a distribution list.

## How to decide

| Question | Source |
| --- | --- |
| Who is an elder, deacon, service leader or worship team member? | Active group membership in an active ministry with key `eldership`, `diaconate`, `service-leading` or `worship`, respectively. Display names have no bearing on this decision. |
| Who coordinates? | An active ministry appointment. Coordination alone does not make a person eligible to serve as a team member. |
| Who can be scheduled? | Current ministry members, relevant positions or linked teams, with the existing outside scripture reader exception. Preserve historical plans when someone leaves. |
| Who can perform a People Flow task? | The named assignee or current members of the assigned group, subject to the permissions needed for that action. |
| Who receives a notification? | The selected person, current group members or the people holding an applicable appointment. Delivery also checks channel availability and preferences. Account approvals are security operations routed to authorised reviewers. |
| Who can act in Flocki? | The union of independent grants, checked against the specific resource on every API request. |

## Scope and removal

A coordinator manages the ministry's roster and linked groups through the appointment. Never create a second group administrator assignment for them. A group leader manages ordinary members of their own group when leadership access is enabled. Worship music editing from this position is limited to that team's assigned plans. Remove an appointment to end its grants. Remove membership to end its inherited grants. Keep every independent direct or inherited grant. Neither Superadmin access nor a role called Elder implies church membership.

Keep Services available to authorised planners independently of the optional Service Leading ministry. Enabling a type's suggested roles is a separate access decision. Globally scoped permissions in those roles apply across Flocki. For example, Service Leader grants broad planning access while Service Leader (rostered services only) limits it to an assigned service.

## Operational review

Deploy the API first. Migration 040 converts direct memberships for the four group-based types into linked group memberships, preserving notes. It clears role-based task owners and overrides, disables rules with obsolete role filters, and removes duplicate coordinator mappings. Review affected People Flow tasks and disabled rules before re-enabling them. An existing valid step owner still applies when an override is cleared.

Review earlier administrator assignments and ambiguous group titles under Users & Access → Group access. Reappoint people where appropriate before removing old assignments. Review group leadership and inherited grants under Ministry access. No one is automatically promoted from a legacy title or security role. Untyped legacy data without an explicit feature link needs a type selection to confer a predefined church identity.

## Web implementation

Render the API's responsibilities separately from granted access in People & access. Use the returned ministry and group IDs for actions. Never derive identity by inspecting a user's roles or by comparing visible names. For candidates, use the relevant roster or plan endpoint. Use `accessSession.ts` for UI permission checks and refresh the session after access changes. The server checks every write.

Use the ministry Leadership tab to appoint coordinators and manage enabled group leaders. Standalone groups offer a group leader action directly. Keep ordinary membership editing in Groups. Users & Access → Ministry access controls inherited security permissions. The separate Group access page manages standalone group grants and reviews older assignments.

Run `npm run test:coverage` and `npm run build` after changes. Include tests for controls hidden outside the relevant scope, members without logins, role-only users and the API payload sent when a responsibility changes.
