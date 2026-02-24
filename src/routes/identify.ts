import { Router, Request, Response } from 'express';
import { identifyContact } from '../services/identityService';

const router = Router();

router.post('/', async (req: Request, res: Response) => {
    const { email, phoneNumber } = req.body as { email?: string; phoneNumber?: string };

    // Validation: at least one field must be present and non-empty
    const hasEmail = email !== undefined && email !== null && email.trim() !== '';
    const hasPhone = phoneNumber !== undefined && phoneNumber !== null && phoneNumber.trim() !== '';

    if (!hasEmail && !hasPhone) {
        res.status(400).json({
            error: 'At least one of email or phoneNumber must be provided.',
        });
        return;
    }

    const result = await identifyContact(email, phoneNumber);
    res.status(200).json(result);
});

export default router;
