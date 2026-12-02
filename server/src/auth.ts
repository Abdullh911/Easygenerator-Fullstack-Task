import {
  CanActivate, ConflictException, Controller, createParamDecorator, ExecutionContext, Get, HttpCode,
  Inject, Injectable, Module, OnModuleInit, Post, Req, Res, Body, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';
import argon2 from 'argon2';
import type { Request, Response } from 'express';
import type { HydratedDocument, Model } from 'mongoose';
import { cookieScope, SESSION_COOKIE } from './config';
import type { AppConfig } from './config';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}

export const APP_CONFIG = Symbol('app config');

class SigninDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email!: string;

  @IsString({ message: 'Enter your password.' })
  @IsNotEmpty({ message: 'Enter your password.' })
  password!: string;
}

class SignupDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString({ message: 'Enter your name.' })
  @MinLength(3, { message: 'Enter at least 3 characters for your name.' })
  name!: string;

  @IsString({ message: 'Enter a password.' })
  @MinLength(8, { message: 'Use at least 8 characters for your password.' })
  @Matches(/^(?=[\s\S]*\p{L})(?=[\s\S]*\p{Nd})(?=[\s\S]*[\p{P}\p{S}])/u, {
    message: 'Include a letter, a number, and a special character in your password.',
  })
  password!: string;
}

@Schema({ timestamps: true })
class User {
  @Prop({ required: true, unique: true })
  email!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;
}

const userSchema = SchemaFactory.createForClass(User);

function publicUser(user: HydratedDocument<User>) {
  return { id: user._id.toString(), name: user.name, email: user.email };
}

type PublicUser = ReturnType<typeof publicUser>;
type AuthRequest = Request & { user?: PublicUser };

@Injectable()
class AuthService implements OnModuleInit {
  private dummyHash!: string;

  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  async onModuleInit() {
    await this.users.createIndexes();
    this.dummyHash = await argon2.hash('timing-only', { type: argon2.argon2id });
  }

  async signup({ email, name, password }: SignupDto) {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    try {
      return publicUser(await this.users.create({ email, name, passwordHash }));
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        throw new ConflictException('An account already uses this email address.');
      }
      throw error;
    }
  }

  async signin({ email, password }: SigninDto) {
    const user = await this.users.findOne({ email }).select('+passwordHash').exec();
    const verified = await argon2.verify(user?.passwordHash ?? this.dummyHash, password);
    if (!user || !verified) throw new UnauthorizedException('Email or password is incorrect.');
    return publicUser(user);
  }

  async findUser(id: string) {
    const user = await this.users.findById(id).exec();
    return user && publicUser(user);
  }
}

@Injectable()
class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const id = request.session.userId;
    const user = id && await this.auth.findUser(id);
    if (!user) throw new UnauthorizedException('Sign in to continue.');
    request.user = user;
    return true;
  }
}

const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<AuthRequest>().user,
);

@Controller('auth')
class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('signup')
  async signup(@Body() input: SignupDto) {
    return { user: await this.auth.signup(input) };
  }

  @Post('signin')
  @HttpCode(200)
  async signin(@Body() input: SigninDto, @Req() request: Request) {
    const user = await this.auth.signin(input);
    await new Promise<void>((resolve, reject) => {
      request.session.regenerate((error) => error ? reject(error) : resolve());
    });
    request.session.userId = user.id;
    await new Promise<void>((resolve, reject) => {
      request.session.save((error) => error ? reject(error) : resolve());
    });
    return { user };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: PublicUser) {
    return { user };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (request.session.userId) {
      await new Promise<void>((resolve, reject) => {
        request.session.destroy((error) => error ? reject(error) : resolve());
      });
    }
    response.clearCookie(SESSION_COOKIE, cookieScope(this.config.secureCookie));
  }
}

@Module({ imports: [MongooseModule.forFeature([{ name: User.name, schema: userSchema }])] })
export class AuthModule {
  static configure(config: AppConfig) {
    return {
      module: AuthModule,
      controllers: [AuthController],
      providers: [AuthService, SessionGuard, { provide: APP_CONFIG, useValue: config }],
    };
  }
}
