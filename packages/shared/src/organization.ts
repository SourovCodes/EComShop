import { z } from 'zod';

// Customers and their organizations (a school, a company): who may order
// in a shop. A customer belongs to one shop and to one organization there;
// what they may do comes from their role in it, adjusted per member.

/** pending: waiting for the shop's approval; only active ones can order. */
export const ORGANIZATION_STATUSES = [
  'pending',
  'active',
  'suspended',
  'rejected',
] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const ORGANIZATION_ROLES = ['admin', 'member'] as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

export const ORGANIZATION_PERMISSIONS = [
  /** Its name and tax number. */
  'manageOrganization',
  /** Its billing address. */
  'manageBilling',
  /** Its delivery addresses. */
  'manageLocations',
  /** Members' roles, permissions and addresses; removing members. */
  'manageMembers',
  'inviteMembers',
  /** Every member's orders, not only their own. */
  'viewOrganizationOrders',
  'placeOrders',
] as const;
export type OrganizationPermission = (typeof ORGANIZATION_PERMISSIONS)[number];

/** What each role may do unless a member's own settings say otherwise. */
export const ROLE_PERMISSIONS: Record<
  OrganizationRole,
  readonly OrganizationPermission[]
> = {
  admin: ORGANIZATION_PERMISSIONS,
  member: ['placeOrders'],
};

/** A member's differences from their role: true adds one, false takes it. */
export type PermissionOverrides = Partial<
  Record<OrganizationPermission, boolean>
>;

/** What a member may do: their role's permissions with their own changes. */
export function memberPermissions(
  role: OrganizationRole,
  overrides: PermissionOverrides = {},
): OrganizationPermission[] {
  return ORGANIZATION_PERMISSIONS.filter(
    (permission) =>
      overrides[permission] ?? ROLE_PERMISSIONS[role].includes(permission),
  );
}

export const CUSTOMER_PASSWORD_MIN = 10;
export const INVITATION_DAYS = 7;
export const PASSWORD_RESET_HOURS = 2;
/** Delivery addresses, members and open invitations per organization. */
export const ORGANIZATION_LOCATIONS_MAX = 50;
export const ORGANIZATION_MEMBERS_MAX = 200;

const line = (max: number) => z.string().trim().max(max);
const required = (max: number) => line(max).min(1, 'Required');

export const customerEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Enter an email address'));

export const customerPasswordSchema = z
  .string()
  .min(CUSTOMER_PASSWORD_MIN, `At least ${CUSTOMER_PASSWORD_MIN} characters`)
  .max(200);

/** Countries orders are sent to, as ISO codes. */
export const COUNTRIES = ['CH', 'LI'] as const;
export type Country = (typeof COUNTRIES)[number];

/** A postal address with the person there. */
export const addressSchema = z.object({
  firstName: required(100),
  lastName: line(100),
  /** Empty: the organization's name is used. */
  company: line(150),
  street: required(150),
  /** A second line (c/o, floor); empty for none. */
  street2: line(150),
  postcode: required(12),
  city: required(100),
  country: z.enum(COUNTRIES),
  /** Empty for none. */
  phone: line(40),
});
export type Address = z.infer<typeof addressSchema>;

const organizationFields = {
  name: required(150),
  /** Its VAT or company number; empty for none. */
  taxId: line(50),
  /** Where invoices go; `email` receives them. */
  billing: addressSchema.extend({ email: customerEmailSchema }),
};
export type BillingAddress = Address & { email: string };

const personFields = {
  firstName: required(100),
  lastName: required(100),
};

/** An organization signing up, with the person who becomes its admin. */
export const organizationRegistrationSchema = z.object({
  organization: z.object(organizationFields),
  user: z.object({
    ...personFields,
    email: customerEmailSchema,
    password: customerPasswordSchema,
  }),
});
export type OrganizationRegistration = z.input<
  typeof organizationRegistrationSchema
>;
export type OrganizationRegistrationData = z.output<
  typeof organizationRegistrationSchema
>;

export const customerSignInSchema = z.object({
  email: customerEmailSchema,
  password: z.string().min(1).max(200),
});
export type CustomerSignInData = z.output<typeof customerSignInSchema>;

export const customerProfileSchema = z.object(personFields);
export type CustomerProfileData = z.output<typeof customerProfileSchema>;

export const customerPasswordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: customerPasswordSchema,
});
export type CustomerPasswordChangeData = z.output<
  typeof customerPasswordChangeSchema
>;

export const passwordForgotSchema = z.object({ email: customerEmailSchema });
export const passwordResetSchema = z.object({
  token: z.string().min(20).max(200),
  password: customerPasswordSchema,
});
export type PasswordResetData = z.output<typeof passwordResetSchema>;

export const organizationUpdateSchema = z.object(organizationFields);
export type OrganizationUpdate = z.input<typeof organizationUpdateSchema>;
export type OrganizationUpdateData = z.output<typeof organizationUpdateSchema>;

/** A delivery address: `name` is what members pick it by. */
export const locationInputSchema = addressSchema.extend({
  name: required(100),
  isDefault: z.boolean(),
});
export type LocationInput = z.input<typeof locationInputSchema>;
export type LocationInputData = z.output<typeof locationInputSchema>;

export const invitationInputSchema = z.object({
  email: customerEmailSchema,
  role: z.enum(ORGANIZATION_ROLES),
});
export type InvitationInputData = z.output<typeof invitationInputSchema>;

export const invitationAcceptSchema = z.object({
  token: z.string().min(20).max(200),
  ...personFields,
  password: customerPasswordSchema,
});
export type InvitationAcceptData = z.output<typeof invitationAcceptSchema>;

const overridesSchema = z.partialRecord(
  z.enum(ORGANIZATION_PERMISSIONS),
  z.boolean(),
);

/** What an organization's admin sets on a member. */
export const memberUpdateSchema = z.object({
  role: z.enum(ORGANIZATION_ROLES),
  /** False: can sign in but not order or see anything of the organization. */
  active: z.boolean(),
  permissions: overridesSchema,
  /** The delivery addresses they may use; null: all of them. */
  locationIds: z.array(z.uuid()).max(ORGANIZATION_LOCATIONS_MAX).nullable(),
});
export type MemberUpdate = z.input<typeof memberUpdateSchema>;
export type MemberUpdateData = z.output<typeof memberUpdateSchema>;

export type Customer = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
};

export type Organization = {
  id: string;
  shopId: string;
  name: string;
  taxId: string;
  status: OrganizationStatus;
  billing: BillingAddress;
  createdAt: string;
};

export type OrganizationLocation = Address & {
  id: string;
  name: string;
  isDefault: boolean;
};

export type OrganizationMember = {
  id: string;
  customer: Customer;
  role: OrganizationRole;
  active: boolean;
  /** Their own changes to the role's permissions. */
  overrides: PermissionOverrides;
  /** What that comes to (memberPermissions). */
  permissions: OrganizationPermission[];
  locationIds: string[] | null;
};

export type OrganizationInvitation = {
  id: string;
  email: string;
  role: OrganizationRole;
  expiresAt: string;
  expired: boolean;
};

/** The signed-in customer, their organization and what they may do in it. */
export type CustomerAccount = {
  customer: Customer;
  organization: Organization;
  role: OrganizationRole;
  permissions: OrganizationPermission[];
  /**
   * An active member with placeOrders in an active organization: the only
   * ones who can order.
   */
  canOrder: boolean;
};

/** A sign-in's answer: `token` is the session, kept by the storefront. */
export type CustomerSignIn = { token: string; account: CustomerAccount };

/** What an invitation's link shows before it is accepted. */
export type InvitationPreview = {
  organizationName: string;
  email: string;
  role: OrganizationRole;
};

// The admin's side.

export const organizationListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum([...ORGANIZATION_STATUSES, 'all']).default('all'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type OrganizationListQuery = z.input<typeof organizationListQuerySchema>;
export type OrganizationListQueryData = z.output<
  typeof organizationListQuerySchema
>;

export type OrganizationListItem = Organization & { memberCount: number };
export type OrganizationPage = {
  items: OrganizationListItem[];
  total: number;
  nextOffset: number | null;
};

/** One organization with everything in it, for the admin. */
export type OrganizationDetail = Organization & {
  members: OrganizationMember[];
  locations: OrganizationLocation[];
  invitations: OrganizationInvitation[];
};

export const organizationStatusSchema = z.object({
  status: z.enum(ORGANIZATION_STATUSES),
});
export type OrganizationStatusData = z.output<typeof organizationStatusSchema>;
