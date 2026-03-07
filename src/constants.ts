export const STATUS_LABELS: Record<string, string> = {
    CREATED: 'In Specification',
    NOT_PLANNED: 'Not Planned',
    IN_REALIZATION: 'In Implementation',
    IN_TESTING: 'In Testing',
    SUCCESSFULLY_TESTED: 'Successfully Tested',
    APPROVED_FOR_DEPLOYMENT: 'Ready for Production',
    CONFIRMED: 'Deployed',
};

export const PRIORITY_LABELS: Record<number, string> = {
    10: 'Very High',
    20: 'High',
    30: 'Medium',
    40: 'Low',
};
