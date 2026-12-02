import Joi from "joi";
import { Request, Response, NextFunction } from "express";
import { PaymentMethodEnum, WalletEnum } from "../enums/transaction.enum";

export const validatePublicUserId = (req: Request, res: Response, next: NextFunction) => {
  const { error } = Joi.string().hex().length(24).required().validate(req.params.userId);
  if (error) {
    res.status(400).json({ code: 400, status: 'fail', message: 'A valid userId is required' });
    return;
  }
  next();
};

export const validatePublicUserReviewsQuery = (req: Request, res: Response, next: NextFunction) => {
  const schema = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(50).default(10),
    sortBy: Joi.string().valid('newest', 'mostRelevant').default('newest'),
    type: Joi.string().valid('all', 'expert', 'job_owner').default('all'),
  });
  const { error, value } = schema.validate(req.query, { abortEarly: false, convert: true });
  if (error) {
    res.status(400).json({
      code: 400,
      status: 'fail',
      message: error.details.map((detail) => detail.message).join(', '),
    });
    return;
  }
  req.query = value;
  next();
};

export const validateUserReviewHelpful = (req: Request, res: Response, next: NextFunction) => {
  const schema = Joi.object({
    reviewId: Joi.string().hex().length(24).required().messages({
      'string.hex': 'reviewId must only contain hexadecimal characters',
      'string.length': 'reviewId must be 24 characters long',
      'any.required': 'reviewId is required',
    }),
    isHelpful: Joi.boolean().required().messages({
      'boolean.base': 'isHelpful must be true or false',
      'any.required': 'isHelpful is required',
    }),
  });
  const { error, value } = schema.validate(
    { reviewId: req.params.reviewId, isHelpful: req.query.isHelpful },
    { abortEarly: false, convert: true },
  );
  if (error) {
    res.status(400).json({
      code: 400,
      status: 'fail',
      message: error.details.map((detail) => detail.message).join(', '),
    });
    return;
  }
  req.params.reviewId = value.reviewId;
  req.query.isHelpful = value.isHelpful;
  next();
};

export const validateRegisterUser = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      email: Joi.string().email().required().messages({
        "string.base": "Email must be a string",
        "string.email": "Invalid email format",
        "string.empty": "Email is required",
      }),
      password: Joi.string().min(6).required().messages({
        "string.base": "Password must be a string",
        "string.empty": "Password is required",
        "string.min": "Password must be at least 6 characters",
      }),
      referralCode: Joi.string().trim().max(50).optional(),
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
       res.status(400).json({ errors: errorMessages });
       return;
    }
  
    next();
  };

  export const validateLoginUser = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      email: Joi.string().email().required().messages({
        "string.base": "Email must be a string",
        "string.email": "Invalid email format",
        "string.empty": "Email is required",
      }),
      password: Joi.string().required().messages({
        "string.base": "Password must be a string",
        "string.empty": "Password is required",
      }),
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
      res.status(400).json({ errors: errorMessages });
      return;
    }
  
    next();
  };
  export const validateVerifyEmail = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      email: Joi.string().email().required().messages({
        "string.base": "Email must be a string",
        "string.email": "Invalid email format",
        "string.empty": "Email is required",
      }),
      otp: Joi.string().required().messages({
        "string.base": "OTP must be a string",
        "string.empty": "OTP is required",
      }),
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
       res.status(400).json({ errors: errorMessages });
       return;
    }
  
    next();
  };
  export const validateForgetPassword = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      email: Joi.string().email().required().messages({
        "string.base": "Email must be a string",
        "string.email": "Invalid email format",
        "string.empty": "Email is required",
      }),
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
      res.status(400).json({ errors: errorMessages });
      return;
    }
  
    next();
  };
  export const validateResetPassword = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      email: Joi.string().email().required(),
      newPassword: Joi.string().min(6).required(),
    }).messages({
      "any.required": "{#label} is required",
      "string.email": "Invalid email format",
      "string.min": "Password must be at least 6 characters",
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
       res.status(400).json({ errors: errorMessages });
       return;
    }
  
    next();
  };

export const validateAdminTriggeredPasswordReset = (req: Request, res: Response, next: NextFunction) => {
  const schema = Joi.object({
    token: Joi.string().required(),
    password: Joi.string().min(8).required(),
    confirmPassword: Joi.string().valid(Joi.ref("password")).required(),
  });
  const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
  if (error) {
    res.status(400).json({ errors: error.details.map((detail) => detail.message) });
    return;
  }
  req.body = value;
  next();
};
    export const validatePasswordOtp = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      email: Joi.string().email().required(),
      otp: Joi.string().required(),
    }).messages({
      "any.required": "{#label} is required",
      "string.email": "Invalid email format",
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
       res.status(400).json({ errors: errorMessages });
       return;
    }
  
    next();
  };
  export const validateUpdateAccountDetails = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      password: Joi.string().required(),
      number: Joi.string().required(),
      holdersName: Joi.string().required(),
      bank: Joi.string().required(),
    }).messages({
      "any.required": "{#label} is required",
      "string.empty": "{#label} cannot be empty",
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
       res.status(400).json({ errors: errorMessages });
       return;
    }
  
    next();
  };
  export const validateChangePassword = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(6).required(),
    }).messages({
      "any.required": "{#label} is required",
      "string.min": "New password must be at least 6 characters",
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
     res.status(400).json({ errors: errorMessages });
     return;
    }
  
    next();
  };
  
export const validatePaymentForVerification = (req: Request, res: Response, next: NextFunction) => {
      const schema = Joi.object({      
        verificationId: Joi.string().required().messages({
          'string.base': 'verification ID must be a string',
          'string.empty': 'verification ID is required',
        }),
        paymentMethod: Joi.string()
          .valid(...Object.values(PaymentMethodEnum))
          .required()
          .messages({
            'string.base': 'Payment method must be a string',
            'any.only': 'Payment method must be one of the allowed values',
            'string.empty': 'Payment method is required',
          }),
        currency: Joi.string()
          .valid(...Object.values(WalletEnum))
          .required()
          .messages({
            'string.base': 'Currency must be a string',
            'any.only': 'Currency must be one of the allowed values',
            'string.empty': 'Currency is required',
          }),
        redirectUrl: Joi.string().uri().required().messages({
          'string.base': 'Redirect URL must be a string',
          'string.uri': 'Redirect URL must be a valid URL',
          'string.empty': 'Redirect URL is required',
        }),
  });
    
      const { error } = schema.validate(req.body, { abortEarly: false });
    
      if (error) {
        const errorMessages = error.details.map((detail) => detail.message);
         res.status(400).json({ errors: errorMessages });
         return;
      }
    
      next();
    };

export const validateUpdateUser = (req: Request, res: Response, next: NextFunction) => {
    const schema = Joi.object({
      firstName: Joi.string().required().messages({
        "string.base": "First Name must be a string",
        "string.empty": "first Name is required",
      }),
      lastName: Joi.string().required().messages({
        "string.base": "Last Name must be a string",
        "string.empty": "Last Name is required",
      }),
      gender: Joi.string().required().messages({
        "string.base": "Gender must be a string",
        "string.empty": "Gender is required",
      }),      
      countryCode: Joi.string().required().messages({
        "string.base": "Country Code must be a string",
        "string.empty": "Country Code is required",
      }),      
      languages: Joi.array().items(Joi.string()).required().messages({
        "array.base": "Languages must be an array",
        "string.empty": "Languages is required",
      }),      
      houseAddress: Joi.string().required().messages({
        "string.base": "House Address must be a string",
        "string.empty": "House Address is required",
      }),      
      mobile: Joi.string().required().messages({
        "string.base": "Mobile must be a string",
        "string.empty": "Mobile is required",
      }),      
      city: Joi.string().required().messages({
        "string.base": "City must be a string",
        "string.empty": "City is required",
      }),      
      state: Joi.string().required().messages({
        "string.base": "State must be a string",
        "string.empty": "State is required",
      }),
      country: Joi.string().required().messages({
        "string.base": "Country must be a string",
        "string.empty": "Country is required",
      }),
      bio: Joi.string().required().messages({
        "string.base": "Bio must be a string",
        "string.empty": "Bio is required",
      }),
    });
  
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
      const errorMessages = error.details.map((detail) => detail.message);
       res.status(400).json({ errors: errorMessages });
       return;
    }
  
    next();
  };
